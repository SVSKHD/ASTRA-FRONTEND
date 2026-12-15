/**
 * A project's timeline: everything that moved it forward, by day, newest first.
 * Pure (no stores), so it is easy to test. Sources:
 * - progress updates you write (for the day they belong to),
 * - linked tasks: added and completed,
 * - linked notes: created and last edited (Markdown notes say so),
 * - links added (GitHub repos, pull requests, issues, commits, pages),
 * - commits on linked GitHub repos (read through Aureon),
 * - the project's own start.
 */
import { hm, toISO } from '@/lib/date'
import type { ISODate, Note, Project, Task } from '@/types'
import { LINK_ICON } from './links'

export type TlKind = 'update' | 'start' | 'task_add' | 'task_done' | 'note_add' | 'note_edit' | 'link' | 'commit'
export interface TlItem {
  key: string
  kind: TlKind
  date: ISODate
  /** "HH:MM" or '' when only the day is known */
  time: string
  icon: string
  /** short verb shown before the title */
  verb: string
  title: string
  meta: string
  /** progress update text */
  text?: string
  ref?: { k: 'task' | 'note'; id: string }
  url?: string
  updId?: string
}
export interface TlDay {
  date: ISODate
  items: TlItem[]
  /** a progress update was written for this day */
  progress: boolean
}
export interface RepoCommit {
  repo: string
  sha: string
  msg: string
  /** ISO time from GitHub */
  at: string
  author: string
  url?: string | null
}
export type TlFilter = 'all' | 'progress' | 'tasks' | 'notes' | 'github'

const FILTER: Record<TlFilter, (k: TlKind) => boolean> = {
  all: () => true,
  progress: (k) => k === 'update' || k === 'start',
  tasks: (k) => k === 'task_add' || k === 'task_done',
  notes: (k) => k === 'note_add' || k === 'note_edit',
  github: (k) => k === 'link' || k === 'commit',
}

/** "2026-12-15T09:30" stamps and GitHub ISO times → local day + time */
function split(st: string): { date: ISODate; time: string } {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(st)) return { date: st.slice(0, 10), time: st.slice(11, 16) }
  const d = new Date(st)
  if (isNaN(d.getTime())) return { date: st.slice(0, 10), time: '' }
  return { date: toISO(d), time: hm(d) }
}

export function buildTimeline(p: Project, tasks: Task[], notes: Note[], commits: RepoCommit[] = [], filter: TlFilter = 'all'): TlDay[] {
  const items: TlItem[] = []
  const push = (st: string, it: Omit<TlItem, 'date' | 'time'>) => {
    if (!st) return
    const { date, time } = split(st)
    items.push({ ...it, date, time })
  }

  push(p.created, { key: 'start', kind: 'start', icon: 'flag', verb: 'Started', title: p.title, meta: '' })

  for (const u of p.updates) {
    // the time it was written only when written on that same day
    const time = u.at.slice(0, 10) === u.date ? u.at.slice(11, 16) : ''
    items.push({ key: 'u' + u.id, kind: 'update', date: u.date, time, icon: 'trending_up', verb: 'Progress', title: '', meta: '', text: u.text, updId: u.id })
  }

  const byTask = new Map(tasks.map((t) => [t.id, t]))
  for (const id of p.taskIds) {
    const t = byTask.get(id)
    if (!t) continue
    push(t.created, { key: 'ta' + id, kind: 'task_add', icon: 'add_task', verb: 'Task added', title: t.title, meta: '', ref: { k: 'task', id } })
    if (t.done && t.end) push(t.end, { key: 'td' + id, kind: 'task_done', icon: 'check_circle', verb: 'Completed', title: t.title, meta: '', ref: { k: 'task', id } })
  }

  const byNote = new Map(notes.map((n) => [n.id, n]))
  for (const id of p.noteIds) {
    const n = byNote.get(id)
    if (!n) continue
    const md = (n.kind ?? 'md') === 'md'
    const title = n.title || 'Untitled note'
    push(n.created, { key: 'na' + id, kind: 'note_add', icon: md ? 'markdown' : 'note_add', verb: md ? 'Markdown note' : 'Note', title, meta: '', ref: { k: 'note', id } })
    if (n.updated && n.updated > n.created) push(n.updated, { key: 'ne' + id, kind: 'note_edit', icon: 'edit_note', verb: 'Edited', title, meta: md ? 'Markdown' : '', ref: { k: 'note', id } })
  }

  for (const l of p.links) push(l.at, { key: 'l' + l.id, kind: 'link', icon: LINK_ICON[l.kind], verb: l.kind === 'link' ? 'Link' : 'GitHub', title: l.title, meta: '', url: l.url })

  for (const c of commits) push(c.at, { key: 'c' + c.repo + c.sha, kind: 'commit', icon: 'commit', verb: 'Commit', title: c.msg, meta: `${c.repo} · ${c.sha.slice(0, 7)}${c.author ? ' · ' + c.author : ''}`, url: c.url || undefined })

  const pass = FILTER[filter]
  const days = new Map<ISODate, TlDay>()
  for (const it of items.filter((x) => pass(x.kind))) {
    let d = days.get(it.date)
    if (!d) days.set(it.date, (d = { date: it.date, items: [], progress: false }))
    d.items.push(it)
    if (it.kind === 'update') d.progress = true
  }
  const out = [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
  // within a day: progress updates first, then newest first ('' = start of the day)
  for (const d of out) d.items.sort((a, b) => (a.kind === 'update' ? 0 : 1) - (b.kind === 'update' ? 0 : 1) || b.time.localeCompare(a.time))
  return out
}

/** linked task progress */
export function taskProgress(p: Project, tasks: Task[]) {
  const ts = p.taskIds.map((id) => tasks.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const done = ts.filter((t) => t.done).length
  return { done, total: ts.length, pct: ts.length ? Math.round((done / ts.length) * 100) : 0 }
}

/** days (last `n`, oldest first) with anything on the timeline, for the activity strip */
export function activityStrip(days: TlDay[], today: ISODate, n = 14): { date: ISODate; level: 0 | 1 | 2 }[] {
  const by = new Map(days.map((d) => [d.date, d]))
  const out: { date: ISODate; level: 0 | 1 | 2 }[] = []
  const t = new Date(today + 'T12:00')
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(t)
    d.setDate(t.getDate() - i)
    const k = toISO(d)
    const day = by.get(k)
    out.push({ date: k, level: !day ? 0 : day.progress ? 2 : 1 })
  }
  return out
}
