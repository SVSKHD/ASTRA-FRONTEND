/**
 * Notes view state and behaviour: list filters, Markdown editor mode, the
 * saving indicator, version snapshots, attach/unlink, convert-to-task,
 * consolidation (merge), Markdown import/export.
 * Data changes go through useWorkspace() and are logged like the prototype.
 */
import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'
import { useWorkspace } from '@/stores/workspace'
import { useUi } from '@/stores/ui'
import { TODAY, fmtDate, fmtTime, hm, nowStamp, relDate } from '@/lib/date'
import { escapeHtml, uid } from '@/lib/util'
import type { Note, Task } from '@/types'
import { NT, md2html, openChecklist } from './markdown'

export type NotesLayout = 'grid' | 'list'
export type MdMode = 'visual' | 'source' | 'split' | 'preview'

export interface Consolidated {
  src: string[]
  at: string
}
/** Notes can carry a `consolidated` marker (made by Bubbles from other notes). */
export const consOf = (n: Note) => (n.consolidated as Consolidated | null | undefined) || null

export interface NewNoteInit {
  title?: string
  md?: string | boolean
  body?: string
  kind?: 'md' | 'rich'
  tags?: string[]
  consolidated?: Consolidated | null
  /** attach the new note to this task */
  attachTo?: string
  /** called with the new note's id (e.g. the New task draft adds it to its list) */
  onCreated?: (id: string) => void
  /** open the editor (default true) */
  open?: boolean
}

/** "Today, 9am" for a stamp (prototype fDT). */
export const fDT = (st?: string | null) => (st ? relDate(st.slice(0, 10)) + ', ' + fmtTime(st.slice(11, 16)) : '—')

export const useNotes = defineStore('notes', () => {
  const ws = useWorkspace()
  const ui = useUi()

  const q = ref('')
  const tag = ref<string | null>(null)
  /** the Archived view (archived notes only) */
  const showArchived = ref(false)
  // grid or list: a per-device choice, remembered here (not synced)
  const LAYOUT_KEY = 'astra-notes-layout'
  const layout = ref<NotesLayout>(
    (() => {
      try {
        return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid'
      } catch {
        return 'grid'
      }
    })(),
  )
  watch(layout, (v) => {
    try {
      localStorage.setItem(LAYOUT_KEY, v)
    } catch {
      /* storage blocked: the choice lasts for this visit */
    }
  })
  /** Markdown notes open in the visual (WYSIWYG) editor */
  const mdMode = ref<MdMode>('visual')
  const saving = ref(false)

  // ---- editing ------------------------------------------------------------
  let svT: ReturnType<typeof setTimeout> | undefined
  function markSaving() {
    clearTimeout(svT)
    if (!saving.value) saving.value = true
    svT = setTimeout(() => (saving.value = false), 650)
  }
  const edLogged: Record<string, boolean> = {}
  function logEdit(id: string) {
    if (edLogged[id]) return
    edLogged[id] = true
    ws.addLog('note_edited', ws.noteTitle(id), { k: 'note', id })
  }
  /** Update a note and bump its edited time (prototype updNote). */
  function updNote(id: string, p: Partial<Note>) {
    ws.updNote(id, { ...p, updated: nowStamp() })
  }

  // ---- versions -----------------------------------------------------------
  /** Content when the editor opened; a version is kept on close if it changed. */
  let verBase: { id: string; v: string } | null = null
  const content = (n: Note) => (n.kind === 'md' ? n.md || '' : n.body)
  function beginEdit(id: string) {
    if (verBase?.id === id) return
    if (verBase) snapNote()
    const n = ws.note(id)
    verBase = n ? { id, v: content(n) } : null
  }
  function snapNote() {
    if (!verBase) return
    const base = verBase
    verBase = null
    const n = ws.note(base.id)
    if (!n) return
    if (content(n) !== base.v) ws.updNote(n.id, (x) => ({ versions: [{ at: nowStamp(), v: base.v }, ...(x.versions || [])].slice(0, 20) }))
  }

  /** Keep the note as it is now in its version history (before Format changes it). */
  function keepVersion(id: string) {
    const n = ws.note(id)
    if (!n || !content(n).trim() || n.versions?.[0]?.v === content(n)) return
    ws.updNote(id, (x) => ({ versions: [{ at: nowStamp(), v: content(n) }, ...(x.versions || [])].slice(0, 20) }))
  }

  // ---- create / open / delete --------------------------------------------
  function openNote(id: string) {
    beginEdit(id)
    ui.open('note', { id })
  }
  function newNote(o: NewNoteInit = {}) {
    const id = uid('n')
    const now = nowStamp()
    const n: Note = {
      id,
      kind: o.kind || 'md',
      md: typeof o.md === 'string' ? o.md : '',
      versions: [],
      consolidated: o.consolidated || null,
      title: o.title || '',
      body: o.body || '',
      check: [],
      tags: o.tags || [],
      pinned: false,
      files: [],
      created: now,
      updated: now,
    }
    ws.notes = [n, ...ws.notes]
    ws.addLog('note_created', n.title || 'Untitled note', { k: 'note', id })
    if (o.attachTo) attach(o.attachTo, [id], n.title || 'Untitled note')
    o.onCreated?.(id)
    if (o.open !== false) openNote(id)
    return id
  }
  function attach(tid: string, ids: string[], title?: string) {
    const t = ws.task(tid)
    if (!t) return
    const add = ids.filter((i) => !t.noteIds.includes(i))
    if (!add.length) return
    ws.updTask(tid, { noteIds: [...t.noteIds, ...add] })
    add.forEach((i) => ws.addLog('note_linked', (title || ws.noteTitle(i)) + ' → ' + t.title, { k: 'note', id: i }))
    ui.toast(add.length + ' note' + (add.length > 1 ? 's' : '') + ' attached', 'link')
  }
  function unlink(tid: string, nid: string) {
    const t = ws.task(tid)
    if (!t) return
    ws.updTask(tid, { noteIds: t.noteIds.filter((x) => x !== nid) })
    ws.addLog('note_unlinked', ws.noteTitle(nid) + ' ← ' + t.title, { k: 'note', id: nid })
    ui.toast('Note unlinked · original note kept', 'link_off')
  }
  function deleteNote(id: string) {
    if (ui.props.note?.id === id) verBase = null
    ws.notes = ws.notes.filter((n) => n.id !== id)
    ws.tasks = ws.tasks.map((t) => (t.noteIds.includes(id) ? { ...t, noteIds: t.noteIds.filter((x) => x !== id) } : t))
    if (ui.props.note?.id === id) ui.close('note')
    ui.toast('Note deleted', 'delete')
  }

  /** Same task shape the todo feature's createTask builds (no reminder). */
  function createTask(f: { title: string; desc: string; tags: string[]; date: string; startDate: string; noteIds: string[] }) {
    const id = uid('t')
    const now = nowStamp()
    const t: Task = {
      id,
      title: f.title.trim(),
      desc: f.desc || '',
      tags: f.tags,
      created: now,
      start: f.startDate + 'T' + (hm() || '09:00'),
      scheduled: f.date,
      time: null,
      dur: 30,
      done: false,
      end: null,
      history: [],
      rollovers: [],
      noteIds: f.noteIds,
      remId: null,
      keep: null,
    }
    ws.tasks = [...ws.tasks, t]
    ws.addLog('task_created', t.title, { k: 'task', id }, relDate(t.scheduled))
    return id
  }
  function convertNote(id: string) {
    const n = ws.note(id)
    if (!n) return
    const tid = createTask({ title: n.title || 'Untitled task', desc: NT(n).slice(0, 140), tags: n.tags, date: ui.selDate, startDate: TODAY, noteIds: [id] })
    ui.toast('Task created from note · note attached', 'add_task')
    return tid
  }
  function mdToTasks(n: Note) {
    const items = openChecklist(n.md || '')
    if (!items.length) return ui.toast('No open checklist items in this note', 'info')
    items.forEach((x) => createTask({ title: x, desc: '', tags: n.tags, date: ui.selDate, startDate: ui.selDate, noteIds: [n.id] }))
    ui.toast(items.length + ' tasks added to ' + relDate(ui.selDate), 'playlist_add_check')
  }

  // ---- import / export ----------------------------------------------------
  /** The hidden file input (MarkdownImport.vue) registers itself here. */
  const importEl = shallowRef<HTMLInputElement | null>(null)
  function importMarkdown() {
    if (importEl.value) return importEl.value.click()
    // Not on screen (another tab, no note open): use a transient input with the same settings.
    const el = document.createElement('input')
    el.type = 'file'
    el.accept = '.md,.markdown,text/markdown,text/plain'
    el.onchange = () => {
      const f = el.files?.[0]
      if (f) importFile(f)
    }
    el.click()
  }
  function importFile(f: File) {
    const rd = new FileReader()
    rd.onload = () => {
      newNote({ title: f.name.replace(/\.(md|markdown)$/i, ''), md: String(rd.result) })
      ui.toast('Imported ' + f.name, 'upload_file')
    }
    rd.readAsText(f)
  }
  function exportMd(n: Note) {
    const blob = new Blob([n.md || ''], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (n.title || 'note').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.md'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    ui.toast('Exported ' + a.download, 'download')
  }
  function exportPdf(n: Note) {
    const w = window.open('', '_blank')
    if (!w) return ui.toast('Allow pop-ups to export the PDF', 'picture_as_pdf')
    w.document.write(
      `<!doctype html><html><head><title>${escapeHtml(n.title || 'Note')}</title><style>body{font-family:-apple-system,Helvetica,sans-serif;max-width:720px;margin:40px auto;color:#16181d;--fill:#f1f2f4;--sep:#e3e5e8;--text2:#555;--text3:#888;--accent:#2b6be6;--ok:#2a8a4a;--glass-strong:#fff}button{display:none}</style></head><body>${md2html(n.md, [])}</body></html>`,
    )
    w.document.close()
    setTimeout(() => {
      w.focus()
      w.print()
    }, 300)
  }
  function copyText(s: string, msg: string) {
    try {
      void navigator.clipboard.writeText(s)
    } catch {
      /* clipboard blocked */
    }
    ui.toast(msg, 'content_copy')
  }

  // ---- consolidation ------------------------------------------------------
  function consolidate(ns: Note[], title: string, v: number) {
    const seen = new Set<string>()
    type S = { x: string; n: Note; ck?: boolean; d?: boolean }
    const S: S[] = []
    const kk = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
    const push = (o: S) => {
      const k = kk(o.x)
      if (o.x.length > 3 && !seen.has(k)) {
        seen.add(k)
        S.push(o)
      }
    }
    ns.forEach((n) => {
      if (n.kind === 'md') ((n.md || '').match(/^\s*[-*]\s+\[ \]\s+.+$/gm) || []).forEach((l) => push({ x: l.replace(/^\s*[-*]\s+\[ \]\s+/, '').trim(), n, ck: true }))
      n.check.forEach((c) => push({ x: c.t, n, ck: true, d: c.d }))
      NT(n)
        .split(/(?<=[.!?])\s+/)
        .forEach((x) => push({ x: x.trim(), n }))
    })
    const req = S.filter((s) => !s.ck && /\b(must|need|needs|should|require|requires|has to)\b/i.test(s.x))
    const act = S.filter((s) => s.ck && !s.d).concat(
      S.filter((s) => !s.ck && /^(add|replace|shorten|send|check|remove|fix|update|log|compare|confirm)\b/i.test(s.x)),
    )
    const qs = S.filter((s) => !s.ck && (/\?$/.test(s.x) || /open question|tbd|decide/i.test(s.x)))
    const vals: Record<string, { v: string; n: Note }[]> = {}
    ns.forEach((n) => {
      const re = /\b([a-z]+)\s*(\d+(?:\.\d+)?)\s*(px|ms|%|inr)\b/gi
      let m: RegExpExecArray | null
      const txt = NT(n)
      while ((m = re.exec(txt))) {
        const k = m[1].toLowerCase() + ' ' + m[3].toLowerCase()
        ;(vals[k] = vals[k] || []).push({ v: m[2] + m[3], n })
      }
    })
    const conf = Object.entries(vals)
      .filter(([, a]) => new Set(a.map((x) => x.v)).size > 1 && new Set(a.map((x) => x.n.id)).size > 1)
      .map(([k, a]) => `**${k.split(' ')[0]}**: ${a.map((x) => x.v + ' in ' + x.n.title).join(' vs ')}`)
    const B = (a: S[]) => (a.length ? a.map((s) => '- ' + s.x + ' _(' + (s.n.title || 'Untitled') + ')_').join('\n') : '- None found')
    const src = ns.map((n) => `- [[${n.title || 'Untitled'}]] · edited ${fmtDate(n.updated.slice(0, 10))}`).join('\n')
    const head = `# ${title}\n\n> Consolidated by Bubbles from ${ns.length} notes on ${fmtDate(TODAY)}. The original notes are unchanged.\n\n`
    if (v % 2 === 1)
      return (
        head +
        `## Checklist\n${[...req, ...act].map((s) => '- [ ] ' + s.x).join('\n') || '- [ ] Nothing actionable found'}\n\n## Needs a decision\n${
          [...conf.map((c) => '- ' + c), ...qs.map((s) => '- ' + s.x)].join('\n') || '- Nothing open'
        }\n\n## Sources\n${src}\n`
      )
    return (
      head +
      `## Summary\n${ns.map((n) => '- **' + (n.title || 'Untitled') + '**: ' + (NT(n).split(/(?<=[.!?])\s+/)[0] || '').slice(0, 160)).join('\n')}\n\n## Requirements\n${B(req)}\n\n## Action items\n${
        act.length ? act.map((s) => '- [ ] ' + s.x).join('\n') : '- [ ] None found'
      }\n\n## Contradictions to resolve\n${conf.length ? conf.map((c) => '- ' + c).join('\n') : '- None found'}\n\n## Open decisions\n${B(qs)}\n\n## Sources\n${src}\n`
    )
  }
  /** Source notes of a task that can be consolidated (not themselves consolidated). */
  const mergeSources = (t: Task | undefined) => (t ? t.noteIds.map((i) => ws.note(i)).filter((n): n is Note => !!n && !consOf(n)) : [])
  function openMerge(tid: string, rid?: string | null) {
    const ns = mergeSources(ws.task(tid))
    if (ns.length < 2) return ui.toast('Attach at least two notes to consolidate', 'info')
    ui.open('merge', { taskId: tid, replaceId: rid || null })
  }
  function mergeCmd(e?: MouseEvent) {
    const tp = ui.props.task as { id?: string } | undefined
    if (tp?.id && ui.isOpen('task')) return openMerge(tp.id)
    const c = ws.tasks.filter((t) => t.noteIds.length >= 2)
    if (!c.length) return ui.toast('No task has two or more notes yet', 'info')
    if (c.length === 1) return openMerge(c[0].id)
    const rr = ui.root?.getBoundingClientRect() || new DOMRect(0, 0, window.innerWidth, window.innerHeight)
    const ev =
      e ||
      ({
        clientX: rr.left + rr.width / 2 - 120,
        clientY: rr.bottom - (c.length * 37 + 190),
        stopPropagation() {},
      } as unknown as MouseEvent)
    ui.openMenu(
      ev,
      c.map((t) => ({ icon: 'merge_type', label: t.title, hint: t.noteIds.length + ' notes', run: () => openMerge(t.id) })),
      { point: true },
    )
  }
  function saveMerge(m: { taskId: string; ids: string[]; md: string; attach: boolean; replaceId: string | null }) {
    const t = ws.task(m.taskId)
    const title = (t ? t.title : 'Notes') + ' · consolidated'
    const now = nowStamp()
    if (m.replaceId) {
      ws.updNote(m.replaceId, (x) => ({
        md: m.md,
        updated: now,
        versions: [{ at: now, v: x.md || '' }, ...(x.versions || [])],
        consolidated: { src: m.ids, at: now },
      }))
      ui.close('merge')
      ws.addLog('ai_merge', title, { k: 'note', id: m.replaceId }, 'Replaced after confirmation · previous version kept')
      ui.toast('Consolidated note refreshed · old version kept', 'merge_type')
      return
    }
    const id = uid('n')
    const n: Note = {
      id,
      kind: 'md',
      md: m.md,
      body: '',
      title,
      check: [],
      tags: t ? t.tags : [],
      pinned: false,
      files: [],
      created: now,
      updated: now,
      versions: [],
      consolidated: { src: m.ids, at: now },
    }
    ws.notes = [n, ...ws.notes]
    ui.close('merge')
    if (m.attach && t) attach(t.id, [id], title)
    ws.addLog('ai_merge', title, { k: 'note', id }, m.ids.length + ' source notes · originals kept')
    ui.toast('Saved as a new note', 'merge_type')
  }

  // ---- menus ---------------------------------------------------------------
  function tagMenu(e: MouseEvent, cur: string[], set: (v: string[]) => void) {
    ui.openMenu(
      e,
      ws.tags.map((g) => ({
        icon: 'sell',
        label: '#' + g.id,
        check: cur.includes(g.id),
        run: () => set(cur.includes(g.id) ? cur.filter((x) => x !== g.id) : [...cur, g.id]),
      })),
    )
  }

  return {
    q, tag, layout, showArchived, mdMode, saving, importEl,
    markSaving, logEdit, updNote, beginEdit, snapNote, keepVersion, openNote, newNote, attach, unlink, deleteNote, createTask, convertNote,
    mdToTasks, importMarkdown, importFile, exportMd, exportPdf, copyText, consolidate, mergeSources, openMerge, mergeCmd, saveMerge,
    tagMenu,
  }
})
