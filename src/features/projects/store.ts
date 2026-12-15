/**
 * Projects (Timeline tab): a project gathers tasks, notes (Markdown files too) and links
 * (GitHub repos, pull requests, issues, pages), and keeps a dated progress log.
 * The records live in the workspace store and sync to Aureon like tasks and notes
 * (namespace astra-ws4.projects). Commits on linked GitHub repos are read through Aureon
 * and kept in memory only.
 */
import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { useMockAdapters } from '@/api/client'
import { githubService } from '@/services/github'
import { useActions } from '@/features/actions'
import { useUi, type MenuItem } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, nowStamp } from '@/lib/date'
import { uid } from '@/lib/util'
import type { ISODate, Project, ProjectStatus } from '@/types'
import { parseLink } from './links'
import type { RepoCommit } from './timeline'

const HUES = [255, 320, 150, 25, 200, 75, 295, 0]
const COMMITS_FRESH_MS = 5 * 60_000

export const STATUS: Record<ProjectStatus, { l: string; i: string; c: string }> = {
  active: { l: 'Active', i: 'play_circle', c: 'var(--accent)' },
  paused: { l: 'Paused', i: 'pause_circle', c: 'var(--warn)' },
  done: { l: 'Done', i: 'check_circle', c: 'var(--ok)' },
}

export const useProjects = defineStore('projects', () => {
  const ws = useWorkspace()
  const ui = useUi()

  /** list filters (Timeline → Projects) */
  const q = ref('')
  const show = ref<'open' | 'all' | 'done'>('open')

  /* ---------- projects ---------- */
  function create(title = ''): string {
    const id = uid('p')
    const now = nowStamp()
    const p: Project = {
      id, title: title.trim() || 'New project', desc: '', h: HUES[ws.projects.length % HUES.length], status: 'active',
      created: now, updated: now, taskIds: [], noteIds: [], links: [], updates: [],
    }
    ws.projects = [p, ...ws.projects]
    ws.addLog('project_created', p.title, { k: 'project', id })
    return id
  }
  function open(id: string) {
    ui.open('project', { id })
  }
  function remove(id: string) {
    const p = ws.project(id)
    if (!p) return
    const before = ws.projects.slice()
    ws.projects = ws.projects.filter((x) => x.id !== id)
    ui.close('project')
    ui.toast(`Deleted ${p.title} · its tasks and notes are kept`, 'delete', () => (ws.projects = before))
  }
  const setStatus = (id: string, status: ProjectStatus) => ws.updProject(id, { status })

  /* ---------- tasks and notes ---------- */
  function attach(id: string, k: 'task' | 'note', ids: string[]) {
    const f = k === 'task' ? 'taskIds' : 'noteIds'
    ws.updProject(id, (p) => ({ [f]: [...new Set([...p[f], ...ids])] }))
  }
  function detach(id: string, k: 'task' | 'note', item: string) {
    const f = k === 'task' ? 'taskIds' : 'noteIds'
    const prev = ws.project(id)?.[f].slice() ?? []
    ws.updProject(id, (p) => ({ [f]: p[f].filter((x) => x !== item) }))
    ui.toast(k === 'task' ? 'Task removed from the project' : 'Note removed from the project', 'link_off', () => ws.updProject(id, { [f]: prev }))
  }
  /** new task in this project (the New task form attaches it) */
  function newTask(id: string) {
    useActions().newTask({ projectId: id })
  }
  function newNote(id: string) {
    useActions().newNote({ onCreated: (nid: string) => attach(id, 'note', [nid]) })
  }
  /** pick a .md file: it becomes a Markdown note in this project */
  function importMd(id: string) {
    const el = document.createElement('input')
    el.type = 'file'
    el.accept = '.md,.markdown,text/markdown,text/plain'
    el.multiple = true
    el.onchange = () => {
      const files = [...(el.files || [])]
      files.forEach((f) => {
        const rd = new FileReader()
        rd.onload = () => {
          useActions().newNote({ title: f.name.replace(/\.(md|markdown|txt)$/i, ''), md: String(rd.result), open: false, onCreated: (nid: string) => attach(id, 'note', [nid]) })
        }
        rd.readAsText(f)
      })
      if (files.length) ui.toast(files.length === 1 ? `Imported ${files[0].name}` : `Imported ${files.length} Markdown files`, 'upload_file')
    }
    el.click()
  }

  /* ---------- progress ---------- */
  function addUpdate(id: string, text: string, date: ISODate = TODAY) {
    const t = text.trim()
    if (!t) return
    ws.updProject(id, (p) => ({ updates: [...p.updates, { id: uid('u'), date, text: t, at: nowStamp() }] }))
    const p = ws.project(id)
    ws.addLog('project_update', p?.title || 'Project', { k: 'project', id }, t.length > 80 ? t.slice(0, 79) + '…' : t)
  }
  function editUpdate(id: string, uidx: string, patch: { text?: string; date?: ISODate }) {
    ws.updProject(id, (p) => ({ updates: p.updates.map((u) => (u.id === uidx ? { ...u, ...patch } : u)) }))
  }
  function removeUpdate(id: string, uidx: string) {
    const prev = ws.project(id)?.updates.slice() ?? []
    ws.updProject(id, (p) => ({ updates: p.updates.filter((u) => u.id !== uidx) }))
    ui.toast('Progress update deleted', 'delete', () => ws.updProject(id, { updates: prev }))
  }

  /* ---------- links ---------- */
  /** '' when added, otherwise why not */
  function addLink(id: string, raw: string, title?: string): string {
    const l = parseLink(raw)
    if (!l) return 'That doesn’t look like a web address'
    const p = ws.project(id)
    if (p?.links.some((x) => x.url === l.url)) return 'Already linked'
    ws.updProject(id, (x) => ({ links: [...x.links, { ...l, title: title?.trim() || l.title, id: uid('k'), at: nowStamp() }] }))
    if (l.kind === 'repo' && l.repo) void loadCommits([l.repo], true)
    return ''
  }
  function removeLink(id: string, lid: string) {
    const prev = ws.project(id)?.links.slice() ?? []
    ws.updProject(id, (p) => ({ links: p.links.filter((l) => l.id !== lid) }))
    ui.toast('Link removed', 'link_off', () => ws.updProject(id, { links: prev }))
  }

  /* ---------- GitHub commits (memory only) ---------- */
  const commits = reactive<Record<string, { at: number; list: RepoCommit[]; err: string; busy: boolean }>>({})
  async function loadCommits(repos: string[], force = false) {
    if (useMockAdapters()) return
    await Promise.all(
      [...new Set(repos)].map(async (repo) => {
        const c = commits[repo]
        if (c?.busy || (!force && c && Date.now() - c.at < COMMITS_FRESH_MS)) return
        commits[repo] = { at: c?.at ?? 0, list: c?.list ?? [], err: '', busy: true }
        try {
          const list = await githubService.recentCommits(repo, 20)
          commits[repo] = { at: Date.now(), list: list.map((x) => ({ ...x, repo })), err: '', busy: false }
        } catch (e) {
          commits[repo] = { at: Date.now(), list: c?.list ?? [], err: (e as Error)?.message || 'Couldn’t read commits', busy: false }
        }
      }),
    )
  }
  const reposOf = (p: Project) => [...new Set(p.links.filter((l) => l.repo && (l.kind === 'repo' || l.kind === 'pr' || l.kind === 'commit')).map((l) => l.repo!))]
  const commitsOf = (p: Project) => reposOf(p).flatMap((r) => commits[r]?.list ?? [])

  /* ---------- from a task or note ---------- */
  function menuFor(k: 'task' | 'note', item: string): MenuItem[] {
    const f = k === 'task' ? 'taskIds' : 'noteIds'
    const list = ws.projects.filter((p) => p.status !== 'done' || p[f].includes(item))
    const rows: MenuItem[] = list.map((p) => ({
      icon: 'folder_special',
      label: p.title,
      check: p[f].includes(item),
      run: () => (p[f].includes(item) ? detach(p.id, k, item) : (attach(p.id, k, [item]), ui.toast(`Added to ${p.title}`, 'folder_special'))),
    }))
    return [...rows, ...(rows.length ? [{ sep: true } as MenuItem] : []), { icon: 'create_new_folder', label: 'New project…', run: () => { const id = create(); attach(id, k, [item]); open(id) } }]
  }
  /** "Add to project…" from another menu: opens the project list at the same button */
  function menuFrom(e: MouseEvent, k: 'task' | 'note', item: string) {
    const anchor = (e.currentTarget as Element | null) ?? (e.target as Element | null)
    return () => {
      if (!anchor?.isConnected) return
      const fake = { stopPropagation() {}, currentTarget: anchor, clientX: 0, clientY: 0 } as unknown as MouseEvent
      setTimeout(() => ui.openMenu(fake, menuFor(k, item)), 0)
    }
  }
  const projectsOf = (k: 'task' | 'note', item: string) => ws.projects.filter((p) => (k === 'task' ? p.taskIds : p.noteIds).includes(item))

  return {
    q, show,
    create, open, remove, setStatus, attach, detach, newTask, newNote, importMd,
    addUpdate, editUpdate, removeUpdate, addLink, removeLink,
    commits, loadCommits, reposOf, commitsOf, menuFor, menuFrom, projectsOf,
  }
})
