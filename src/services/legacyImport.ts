/**
 * Bring the workspace ASTRA dev01 kept on Aureon into this app.
 *
 * dev01 stored everything in ONE document per user in Aureon's document store:
 *
 *   GET /api/finance/documents/aureon-notes/{user id}
 *     { todos[], tasks[], notes[], reminders[], tags[], ...settings }
 *
 * (src/firebase.ts AUREON_COLLECTION = 'aureon-notes'; src/stores/app.ts snapshotData();
 *  the doc id is the Aureon user id from /api/auth/me.)
 *
 * The source is only read, never written. Each imported item gets a stable id derived from
 * its dev01 id (`l1-todo-12`, `l1-note-7`, …), so importing again adds only what is new and
 * never duplicates. Archived todos/tasks and cancelled reminders are left out.
 */
import { ApiError, aureon, must } from '@/api/client'
import { pad, toISO } from '@/lib/date'
import type { HM, ISODate, Note, Recurrence, Reminder, Stamp, Task } from '@/types'

export const LEGACY_NAMESPACE = 'aureon-notes'

// ── dev01 shapes (only the fields we read; everything optional, data may be old) ──
interface L1Base {
  id: number | string
  createdAt?: number
  updatedAt?: number
}
interface L1Sched {
  startAt?: number | null
  endAt?: number | null
  allDay?: boolean
  durationMins?: number | null
  parentId?: number | null
  archivedAt?: number | null
  completedAt?: number | null
  done?: boolean
  status?: 'pending' | 'progress' | 'done'
  tag?: string
  reminderIds?: number[]
  noteIds?: number[]
  rolloverCount?: number
  /** dev01: where the item came from (goals create todos/tasks with collection 'goals' / 'goalChecklist') */
  sourceRef?: { collection?: string; id?: number } | null
  /** dev01: goals this item is attached to */
  goalIds?: number[]
}
export interface L1Todo extends L1Base, L1Sched {
  text?: string
  description?: string
}
export interface L1Task extends L1Base, L1Sched {
  title?: string
  notes?: string
  deadline?: string
  repo?: string
  priority?: 'low' | 'normal' | 'high'
}
export interface L1Note extends L1Base {
  text?: string
  title?: string
  tags?: string[]
  pinned?: boolean
  ts?: number
}
export interface L1Reminder extends L1Base {
  title?: string
  note?: string
  start?: string
  repeat?: { type?: string; n?: number; weekdays?: number[] }
  priority?: 'low' | 'normal' | 'high'
  acknowledgedAt?: number | null
  cancelledAt?: number | null
  sourceRef?: { collection?: string; id?: number } | null
}
export interface LegacyWorkspace {
  todos?: L1Todo[]
  tasks?: L1Task[]
  notes?: L1Note[]
  reminders?: L1Reminder[]
  tags?: string[]
  [k: string]: unknown
}

export interface Converted {
  tasks: Task[]
  notes: Note[]
  reminders: Reminder[]
  tags: string[]
  skipped: { archived: number; cancelled: number; already: number; goals: number }
  /** our ids for dev01 goal items (never imported; removed if an earlier import brought them) */
  goalItemIds: string[]
}

/** Only real tasks come over: goal-generated items (and items filed under a goal) stay in dev01. */
const GOAL_SOURCES = new Set(['goals', 'goalChecklist'])
export const isGoalItem = (x: { sourceRef?: { collection?: string } | null; goalIds?: number[] }) =>
  GOAL_SOURCES.has(String(x.sourceRef?.collection ?? '')) || (Array.isArray(x.goalIds) && x.goalIds.length > 0)

const DAY = /^\d{4}-\d{2}-\d{2}$/
const ms = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
const dateOf = (t: number): ISODate => toISO(new Date(t))
const hmOf = (t: number): HM => {
  const d = new Date(t)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const stampOf = (t: number | null, fallback: Stamp): Stamp => (t ? `${dateOf(t)}T${hmOf(t)}` : fallback)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const tagList = (...t: unknown[]) => [...new Set(t.flat().filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()))]

export const legacyId = {
  todo: (id: L1Base['id']) => `l1-todo-${id}`,
  task: (id: L1Base['id']) => `l1-task-${id}`,
  note: (id: L1Base['id']) => `l1-note-${id}`,
  rem: (id: L1Base['id']) => `l1-rem-${id}`,
}

/**
 * Which day a dev01 item belongs to here. A scheduled time wins; a deadline next; a finished
 * item sits on the day it was finished; anything still open lands today, which is where
 * dev01 showed it (its lists carried open items forward).
 */
function dayFor(x: L1Sched & L1Base, today: ISODate, deadline?: string): ISODate {
  const start = ms(x.startAt)
  if (start) return dateOf(start)
  if (deadline && DAY.test(deadline)) return deadline
  const isDone = x.done || x.status === 'done'
  const end = ms(x.completedAt)
  if (isDone) return end ? dateOf(end) : ms(x.createdAt) ? dateOf(ms(x.createdAt)!) : today
  return today
}

function toTask(kind: 'todo' | 'task', x: L1Todo & L1Task, today: ISODate, now: Stamp, remIds: Set<string>, noteIds: Set<string>): Task {
  const created = stampOf(ms(x.createdAt), now)
  const startAt = ms(x.startAt)
  const done = !!(x.done || x.status === 'done')
  const end = done ? stampOf(ms(x.completedAt) ?? ms(x.updatedAt), now) : null
  const dur = x.durationMins && x.durationMins > 0 ? Math.round(x.durationMins) : startAt && ms(x.endAt) ? Math.max(5, Math.round((ms(x.endAt)! - startAt) / 60000)) : 30
  const desc = [kind === 'todo' ? str(x.description) : str(x.notes), kind === 'task' && x.repo ? `Repo: ${x.repo}` : ''].filter(Boolean).join('\n\n')
  const rem = (x.reminderIds || []).map((r) => legacyId.rem(r)).find((r) => remIds.has(r)) ?? null
  return {
    id: kind === 'todo' ? legacyId.todo(x.id) : legacyId.task(x.id),
    title: (kind === 'todo' ? str(x.text) : str(x.title)).trim() || 'Untitled',
    desc,
    tags: tagList(x.tag),
    scheduled: dayFor(x, today, kind === 'task' ? x.deadline : undefined),
    time: startAt && !x.allDay ? hmOf(startAt) : null,
    dur,
    created,
    start: x.status === 'progress' && ms(x.updatedAt) ? stampOf(ms(x.updatedAt), created) : startAt ? stampOf(startAt, created) : created,
    done,
    end,
    history: done && end ? [{ type: 'done', at: end }] : [],
    rollovers: [],
    noteIds: (x.noteIds || []).map((n) => legacyId.note(n)).filter((n) => noteIds.has(n)),
    remId: rem,
    keep: null,
    legacy: { from: 'dev01', kind, id: x.id, parentId: x.parentId ?? null, status: x.status ?? null },
  }
}

function toNote(x: L1Note, now: Stamp): Note {
  const text = str(x.text)
  const firstLine = text.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) || ''
  const created = stampOf(ms(x.createdAt) ?? ms(x.ts), now)
  return {
    id: legacyId.note(x.id),
    kind: 'md',
    md: text,
    versions: [],
    title: (str(x.title).trim() || firstLine).slice(0, 120),
    body: '',
    check: [],
    tags: tagList(x.tags || []),
    pinned: !!x.pinned,
    files: [],
    created,
    updated: stampOf(ms(x.updatedAt) ?? ms(x.ts), created),
    legacy: { from: 'dev01', kind: 'note', id: x.id },
  }
}

const NO_REC: Recurrence = { freq: 'none', interval: 1, days: [], monthDay: null, unit: 'day', end: { type: 'never', date: '', count: 10 } }
function toRec(r: L1Reminder['repeat'], date: ISODate): Recurrence {
  const n = Math.max(1, Math.round(r?.n || 1))
  const dow = new Date(date + 'T12:00').getDay()
  switch (r?.type) {
    case 'hours':
      return { ...NO_REC, freq: 'hourly', interval: n }
    case 'days':
      return n === 1 ? { ...NO_REC, freq: 'daily' } : { ...NO_REC, freq: 'custom', interval: n, unit: 'day' }
    case 'weekdays':
      return { ...NO_REC, freq: 'weekdays', days: [1, 2, 3, 4, 5] }
    case 'weeks':
      return { ...NO_REC, freq: 'weekly', interval: n, days: r.weekdays?.length ? r.weekdays.slice() : [dow] }
    case 'months':
      return { ...NO_REC, freq: 'monthly', interval: n, monthDay: Number(date.slice(8, 10)) }
    case 'years':
      return { ...NO_REC, freq: 'yearly', interval: n }
    default:
      // 'none', and 'minutes' (no equivalent here: kept as a one-off)
      return { ...NO_REC }
  }
}

function toReminder(x: L1Reminder, today: ISODate, now: Stamp): Reminder {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(str(x.start))
  const date = m?.[1] ?? today
  const rec = toRec(x.repeat, date)
  const once = rec.freq === 'none'
  const done = once && !!ms(x.acknowledgedAt)
  return {
    id: legacyId.rem(x.id),
    title: str(x.title).trim() || 'Reminder',
    desc: str(x.note),
    date,
    time: m?.[2] ?? '09:00',
    priority: x.priority === 'high' ? 'high' : x.priority === 'low' ? 'low' : 'medium',
    notify: ['banner'],
    paused: false,
    done,
    doneAt: done ? stampOf(ms(x.acknowledgedAt), now) : null,
    doneOcc: [],
    skip: [],
    over: {},
    link: null,
    created: stampOf(ms(x.createdAt), now),
    rec,
    legacy: { from: 'dev01', kind: 'reminder', id: x.id },
  } as Reminder
}

/** dev01 workspace → this app's items, skipping anything already imported. */
export function convertLegacy(src: LegacyWorkspace, o: { today: ISODate; now: Stamp; have: Set<string> }): Converted {
  const arr = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])
  const skipped = { archived: 0, cancelled: 0, already: 0, goals: 0 }
  const goalItemIds: string[] = []
  const fresh = <T extends { id: string }>(x: T) => {
    if (o.have.has(x.id)) {
      skipped.already++
      return false
    }
    return true
  }

  const rawRems = arr<L1Reminder>(src.reminders).filter((r) => r && r.id != null)
  const liveRems = rawRems.filter((r) => {
    if (isGoalItem(r)) {
      skipped.goals++
      goalItemIds.push(legacyId.rem(r.id))
      return false
    }
    if (ms(r.cancelledAt)) skipped.cancelled++
    return !ms(r.cancelledAt)
  })
  const reminders = liveRems.map((r) => toReminder(r, o.today, o.now))
  const notes = arr<L1Note>(src.notes)
    .filter((n) => n && n.id != null)
    .map((n) => toNote(n, o.now))
  const remIds = new Set([...reminders.map((r) => r.id), ...[...o.have].filter((i) => i.startsWith('l1-rem-'))])
  const noteIds = new Set([...notes.map((n) => n.id), ...[...o.have].filter((i) => i.startsWith('l1-note-'))])

  const tasks: Task[] = []
  for (const [kind, list] of [
    ['todo', arr<L1Todo>(src.todos)],
    ['task', arr<L1Task>(src.tasks)],
  ] as const) {
    for (const x of list) {
      if (!x || x.id == null) continue
      if (isGoalItem(x)) {
        skipped.goals++
        goalItemIds.push(kind === 'todo' ? legacyId.todo(x.id) : legacyId.task(x.id))
        continue
      }
      if (ms(x.archivedAt)) {
        skipped.archived++
        continue
      }
      tasks.push(toTask(kind, x as L1Todo & L1Task, o.today, o.now, remIds, noteIds))
    }
  }

  const out = { tasks: tasks.filter(fresh), notes: notes.filter(fresh), reminders: reminders.filter(fresh) }
  const tags = tagList(arr<string>(src.tags), ...out.tasks.map((t) => t.tags), ...out.notes.map((n) => n.tags))
  return { ...out, tags, skipped, goalItemIds }
}

/** Counts for the confirmation screen. */
export function legacyCounts(src: LegacyWorkspace) {
  const n = (v: unknown) => (Array.isArray(v) ? v.length : 0)
  return { todos: n(src.todos), tasks: n(src.tasks), notes: n(src.notes), reminders: n(src.reminders) }
}

/**
 * Read the dev01 workspace document for this Aureon user. null = there is none.
 * Falls back to the namespace listing when the user id isn't known.
 */
export async function readLegacyWorkspace(userId: string | null | undefined): Promise<{ docId: string; data: LegacyWorkspace; updatedAt: string } | null> {
  if (userId) {
    const r = await aureon.GET('/api/finance/documents/{namespace}/{doc_id}', { params: { path: { namespace: LEGACY_NAMESPACE, doc_id: userId } } })
    if (r.response.status !== 404) {
      const d = must(r)
      return { docId: d.doc_id, data: d.data as LegacyWorkspace, updatedAt: d.updated_at }
    }
  }
  try {
    const page = must(await aureon.GET('/api/finance/documents/{namespace}', { params: { path: { namespace: LEGACY_NAMESPACE }, query: { limit: 50, offset: 0 } } }))
    // the workspace document is the one holding lists (other docs in this namespace are shares)
    const ws = page.items
      .filter((d) => d.data && (Array.isArray((d.data as LegacyWorkspace).todos) || Array.isArray((d.data as LegacyWorkspace).notes)))
      .filter((d) => !userId || (d.data as { ownerId?: string }).ownerId == null || (d.data as { ownerId?: string }).ownerId === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
    return ws ? { docId: ws.doc_id, data: ws.data as LegacyWorkspace, updatedAt: ws.updated_at } : null
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
