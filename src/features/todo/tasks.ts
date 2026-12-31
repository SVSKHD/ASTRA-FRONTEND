/**
 * Task behaviour shared by the todo list, the task dialogs and other features
 * (through the registered actions): complete/reopen, create, quick add, move,
 * delete, menus, note links, and the reminder actions used by inline reminder rows.
 */
import { useActions, type NewTaskInit } from '@/features/actions'
import { occurrenceDone, occurrenceTime, occursOn } from '@/features/reminders/recurrence'
import { HOLIDAYS, makeReminder } from '@/data/seed'
import { TODAY, addDays, diffMinutes, fmtDate, fmtDuration, fmtTime, fromMinutes, hm, nowStamp, relDate, toISO, toMinutes } from '@/lib/date'
import { parseQuickAdd } from '@/lib/quickAdd'
import { stripHtml, uid } from '@/lib/util'
import { useSettings } from '@/stores/settings'
import { useJournal } from '@/features/journal/store'
import { tradeHue, tradeTitle } from '@/features/journal/engine'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useProjects } from '@/features/projects/store'
import type { HM, ISODate, ItemLink, Note, Reminder, Task, TaskCheck } from '@/types'

/** Category hues (prototype CATH). */
export const CAT_HUE = { tasks: 255, notes: 75, calendar: 150, reminders: 25, agents: 295, github: 200, ai: 230, keys: 60 }

/** Plain text of a note (Markdown or rich). */
export const noteText = (n: Note) =>
  n.kind === 'md'
    ? String(n.md || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
        .replace(/[#>*_`~|]|\[TOC\]/g, ' ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/:::details|:::/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : stripHtml(n.body)

/** Form for a new task (NewTaskDialog). */
export interface NewTaskForm {
  title: string
  desc: string
  tags: string[]
  date: ISODate
  time: string
  startDate: ISODate
  startTime: string
  dur: number | string
  remind: boolean
  remTime: string
  noteIds: string[]
  checklist?: TaskCheck[]
  /** add the new task to this project */
  projectId?: string
}

export function newTaskForm(o: NewTaskInit = {}): NewTaskForm {
  const ds = o.date || useUi().selDate
  return {
    title: o.title || '', desc: '', tags: o.tags || [], date: ds, time: o.time || '', startDate: ds, startTime: o.time || hm(),
    dur: 30, remind: false, remTime: o.time || '09:00', noteIds: o.noteIds || [], checklist: [], projectId: o.projectId,
  }
}

export function undoDone(id: string) {
  const ws = useWorkspace()
  const t = ws.task(id)
  if (!t) return
  const h = t.history.slice()
  if (h.length && h[h.length - 1].type === 'done') h.pop()
  ws.updTask(id, { done: false, end: null, history: h })
  ws.addLog('task_reopened', t.title, { k: 'task', id }, 'Completion undone')
  useUi().toast('Undone', 'undo')
}

export function toggleTask(id: string) {
  const ws = useWorkspace()
  const t = ws.task(id)
  if (!t) return
  const now = nowStamp()
  if (t.done) {
    ws.updTask(id, { done: false, end: null, history: [...t.history, { type: 'reopened', at: now }] })
    ws.addLog('task_reopened', t.title, { k: 'task', id }, 'Previous completion kept in history')
  } else {
    const d = diffMinutes(t.start, now)
    ws.updTask(id, { done: true, end: now, history: [...t.history, { type: 'done', at: now, dur: d }] })
    ws.addLog('task_done', t.title, { k: 'task', id }, d > 0 ? 'Took ' + fmtDuration(d) : 'Completed before planned start')
    useUi().toast('Completed · ' + t.title, 'check_circle', () => undoDone(id))
  }
}

/** Create a task from the form. Returns the new id, or null with `err` set when the title is missing. */
export function createTask(f: NewTaskForm): string | null {
  const ws = useWorkspace()
  const ui = useUi()
  const title = f.title.trim()
  if (!title) return null
  const id = uid('t')
  const now = nowStamp()
  let remId: string | null = null
  if (f.remind) {
    remId = uid('r')
    const r = makeReminder(remId, title, { date: f.date, time: f.remTime, link: { k: 'task', id }, created: now })
    ws.reminders = [...ws.reminders, r]
    ws.addLog('rem_created', r.title, { k: 'rem', id: remId }, fmtDate(f.date) + ', ' + fmtTime(f.remTime))
  }
  const t: Task = {
    id, title, desc: f.desc || '', tags: f.tags, created: now, start: f.startDate + 'T' + (f.startTime || '09:00'), scheduled: f.date,
    time: f.time || null, dur: +f.dur || 30, done: false, end: null, history: [], rollovers: [], noteIds: f.noteIds || [], remId, keep: null,
    ...(f.checklist?.some((c) => c.t.trim()) ? { checklist: f.checklist.filter((c) => c.t.trim()).map((c) => ({ ...c, t: c.t.trim() })) } : {}),
  }
  ws.tasks = [...ws.tasks, t]
  if (f.projectId && ws.project(f.projectId)) ws.updProject(f.projectId, (p) => ({ taskIds: [...p.taskIds, id] }))
  ui.close('newTask')
  ws.addLog('task_created', t.title, { k: 'task', id }, relDate(t.scheduled) + (t.time ? ', ' + fmtTime(t.time) : ''))
  t.noteIds.forEach((n) => ws.addLog('note_linked', ws.noteTitle(n) + ' → ' + t.title, { k: 'note', id: n }))
  ui.toast('Added to ' + relDate(t.scheduled) + ' · ' + t.title, 'add_task')
  return id
}

export function openNew(o: NewTaskInit = {}) {
  useUi().open('newTask', { init: o })
}

export function openTask(id: string) {
  useUi().open('task', { id })
}

/** "Call Ravi tomorrow 4pm #aquakart" → a task; with no title it opens the form prefilled. */
export function quickAdd(txt: string) {
  const ui = useUi()
  const ws = useWorkspace()
  const p = parseQuickAdd(txt, ui.selDate)
  if (!p.title) return openNew({ date: p.date, time: p.time || '', tags: p.tags })
  p.tags.forEach((g) => ws.ensureTag(g))
  createTask({ title: p.title, desc: '', tags: p.tags, date: p.date, time: p.time || '', startDate: p.date, startTime: p.time || hm(), dur: 30, remind: false, remTime: '09:00', noteIds: [] })
}

export function moveTask(id: string, date: ISODate, time?: HM | null) {
  const ws = useWorkspace()
  const t = ws.task(id)
  if (!t || !date) return
  if (t.scheduled === date && (time === undefined || time === t.time)) return
  const p: Partial<Task> = { scheduled: date }
  if (time !== undefined) p.time = time
  ws.updTask(id, p)
  const nt = time === undefined ? t.time : time
  ws.addLog('task_moved', t.title, { k: 'task', id }, fmtDate(t.scheduled) + (t.time ? ' ' + fmtTime(t.time) : '') + ' → ' + fmtDate(date) + (nt ? ' ' + fmtTime(nt) : ''))
  useUi().toast('Moved to ' + relDate(date) + (nt ? ', ' + fmtTime(nt) : ''), 'drag_pan')
}

export function deleteTask(id: string) {
  const ws = useWorkspace()
  const ui = useUi()
  const t = ws.task(id)
  if (!t) return
  const at = ws.tasks.findIndex((x) => x.id === id)
  ws.tasks = ws.tasks.filter((x) => x.id !== id)
  ui.close('task')
  const n = t.noteIds.length
  ui.toast(n ? `Task deleted · ${n} linked note${n > 1 ? 's' : ''} kept` : 'Task deleted', 'delete', () => {
    if (ws.task(id)) return
    const list = ws.tasks.slice()
    list.splice(Math.min(at, list.length), 0, t)
    ws.tasks = list
    ui.toast('Restored · ' + t.title, 'undo')
  })
}

/** Attach notes to a task (logged per note). */
export function attachNotes(tid: string, ids: string[], title?: string) {
  const ws = useWorkspace()
  const t = ws.task(tid)
  if (!t) return
  const add = ids.filter((i) => !t.noteIds.includes(i))
  if (!add.length) return
  ws.updTask(tid, { noteIds: [...t.noteIds, ...add] })
  add.forEach((i) => ws.addLog('note_linked', (title || ws.noteTitle(i)) + ' → ' + t.title, { k: 'note', id: i }))
  useUi().toast(`${add.length} note${add.length > 1 ? 's' : ''} attached`, 'link')
}

export function unlinkNote(tid: string, nid: string) {
  const ws = useWorkspace()
  const t = ws.task(tid)
  if (!t) return
  ws.updTask(tid, { noteIds: t.noteIds.filter((x) => x !== nid) })
  ws.addLog('note_unlinked', ws.noteTitle(nid) + ' ← ' + t.title, { k: 'note', id: nid })
  useUi().toast('Note unlinked · original note kept', 'link_off')
}


/** Create a note, attach it to the task and open it. */
export function createNoteFor(tid: string) {
  // the notes feature creates the note, attaches it (logged) and opens it
  useActions().newNote({ attachTo: tid })
}

/** Pick existing notes to attach (the notes feature's picker). */
export function openNotePicker(taskId: string) {
  useUi().open('notePick', { taskId })
}

export function openMerge(tid: string) {
  const ws = useWorkspace()
  const t = ws.task(tid)
  const ns = t ? t.noteIds.map((i) => ws.note(i)).filter((n): n is Note => !!n && !n.consolidated) : []
  if (ns.length < 2) {
    useUi().toast('Attach at least two notes to consolidate', 'info')
    return
  }
  useUi().open('merge', { taskId: tid })
}

export function genSummary(id: string) {
  const ws = useWorkspace()
  const t = ws.task(id)
  if (!t || !t.end) return
  const fDT = (st: string) => relDate(st.slice(0, 10)) + ', ' + fmtTime(st.slice(11, 16))
  ws.updTask(id, {
    aiSummary: `Completed ${fDT(t.end)}, ${fmtDuration(diffMinutes(t.start, t.end))} after it started. ${t.rollovers.length ? 'Rolled over ' + t.rollovers.length + '× before finishing. ' : ''}${t.noteIds.length ? t.noteIds.length + ' note' + (t.noteIds.length > 1 ? 's' : '') + ' attached. ' : ''}Tags: ${t.tags.join(', ') || 'none'}.`,
  })
}

export function openTaskReminder(t: Task) {
  const a = useActions()
  if (t.remId) a.openReminder(t.remId, null)
  else a.newReminder({ title: t.title, date: t.scheduled, time: t.time || '09:00', link: { k: 'task', id: t.id } })
}

export function taskMenu(e: MouseEvent, t: Task) {
  const tom = t.scheduled === addDays(TODAY, 1)
  useUi().openMenu(e, [
    { icon: 'open_in_full', label: 'Open details', run: () => openTask(t.id) },
    { icon: t.done ? 'replay' : 'check_circle', label: t.done ? 'Reopen' : 'Mark complete', run: () => toggleTask(t.id) },
    { sep: true },
    { icon: tom ? 'today' : 'event_upcoming', label: tom ? 'Move to Today' : 'Move to Tomorrow', run: () => moveTask(t.id, tom ? TODAY : addDays(TODAY, 1)) },
    { icon: 'link', label: 'Attach existing note', run: () => openNotePicker(t.id) },
    { icon: 'note_add', label: 'Create and attach note', run: () => createNoteFor(t.id) },
    { icon: 'notification_add', label: t.remId ? 'Edit reminder' : 'Add reminder', run: () => openTaskReminder(t) },
    { icon: 'folder_special', label: 'Add to project…', run: useProjects().menuFrom(e, 'task', t.id) },
    { sep: true },
    { icon: 'delete', label: 'Delete task', danger: true, run: () => deleteTask(t.id) },
  ])
}

export function tagMenu(e: MouseEvent, cur: string[], set: (v: string[]) => void) {
  const ws = useWorkspace()
  useUi().openMenu(
    e,
    ws.tags.map((g) => ({ icon: 'sell', label: '#' + g.id, check: cur.includes(g.id), run: () => set(cur.includes(g.id) ? cur.filter((x) => x !== g.id) : [...cur, g.id]) })),
  )
}

// ── Reminders shown inline in the list ──────────────────────────────────────

export function completeRem(id: string, ds: ISODate) {
  const ws = useWorkspace()
  const r = ws.reminder(id)
  if (!r) return
  const one = r.rec.freq === 'none'
  if (one) ws.updRem(id, { done: true, doneAt: nowStamp() })
  else ws.updRem(id, { doneOcc: [...r.doneOcc, ds] })
  ws.addLog('rem_done', r.title, { k: 'rem', id }, one ? 'Completed' : 'Occurrence on ' + fmtDate(ds) + ' · series continues')
  useUi().toast(one ? 'Reminder completed' : 'Done for ' + relDate(ds) + ' · series continues', 'task_alt')
}

export function uncompleteRem(id: string, ds: ISODate) {
  const ws = useWorkspace()
  const r = ws.reminder(id)
  if (!r) return
  if (r.rec.freq === 'none') ws.updRem(id, { done: false, doneAt: null })
  else ws.updRem(id, { doneOcc: r.doneOcc.filter((x) => x !== ds) })
}

export type SnoozeOpt = { rel?: number; m?: number; at?: HM; tom?: boolean }
export function snooze(id: string, ds: ISODate, o: SnoozeOpt) {
  const ws = useWorkspace()
  const r = ws.reminder(id)
  if (!r) return
  let nd = ds
  let nt: HM
  if (o.rel) nt = fromMinutes(Math.min(1439, toMinutes(occurrenceTime(r, ds)) + o.rel))
  else if (o.tom) {
    nd = addDays(TODAY, 1)
    nt = '09:00'
  } else if (o.at) {
    nd = TODAY
    nt = o.at
  } else {
    const d = new Date(Date.now() + (o.m || 0) * 6e4)
    nt = hm(d)
    nd = toISO(d)
  }
  if (r.rec.freq === 'none') ws.updRem(id, { date: nd, time: nt })
  else if (nd === ds) ws.updRem(id, { over: { ...r.over, [ds]: { ...(r.over[ds] || {}), time: nt } } })
  else {
    ws.updRem(id, { skip: [...r.skip, ds] })
    const c = makeReminder(uid('r'), r.title, { desc: r.desc, date: nd, time: nt, priority: r.priority, link: r.link, created: nowStamp() })
    ws.reminders = [...ws.reminders, c]
  }
  ws.addLog('rem_snoozed', r.title, { k: 'rem', id }, 'Snoozed to ' + relDate(nd) + ', ' + fmtTime(nt))
  useUi().toast('Snoozed to ' + relDate(nd) + ', ' + fmtTime(nt), 'snooze')
}

/** What a reminder links to, with how to open it. */
export function linkInfo(l: ItemLink | null) {
  if (!l) return null
  const ws = useWorkspace()
  const a = useActions()
  if (l.k === 'task') {
    const t = ws.task(l.id)
    return t && { icon: 'task_alt', label: t.title, open: () => a.openTask(t.id) }
  }
  if (l.k === 'note') {
    const n = ws.note(l.id)
    return n && { icon: 'sticky_note_2', label: n.title || 'Untitled note', open: () => a.openNote(n.id) }
  }
  if (l.k === 'event') {
    const e = ws.event(l.id)
    return e && { icon: 'event', label: e.title, open: () => a.openEvent(e.id) }
  }
  return null
}

export function remRowMenu(e: MouseEvent, r: Reminder, ds: ISODate, done: boolean) {
  const rec = r.rec.freq !== 'none'
  const lk = linkInfo(r.link)
  const a = useActions()
  useUi().openMenu(e, [
    { icon: 'open_in_full', label: 'Reminder details', run: () => a.openReminder(r.id, ds) },
    { icon: done ? 'replay' : 'task_alt', label: done ? 'Mark not done' : rec ? 'Complete this occurrence' : 'Complete', run: () => (done ? uncompleteRem(r.id, ds) : completeRem(r.id, ds)) },
    { sep: true },
    { icon: 'snooze', label: 'Snooze 1 hour', disabled: done, run: () => snooze(r.id, ds, { rel: 60 }) },
    { icon: 'event_upcoming', label: 'Snooze to tomorrow, 9am', disabled: done, run: () => snooze(r.id, ds, { tom: true }) },
    { icon: 'edit_calendar', label: rec ? 'Reschedule this occurrence' : 'Reschedule', run: () => a.openReminder(r.id, ds) },
    ...(lk ? [{ sep: true }, { icon: lk.icon, label: 'Open ' + lk.label, run: lk.open }] : []),
  ])
}

// ── Everything on a day (agenda) ────────────────────────────────────────────

export interface DayItem {
  k: 'task' | 'event' | 'rem' | 'trade' | 'hol'
  id: string
  title: string
  time: HM | null
  h: number
  allDay: boolean
  done?: boolean
  notes?: boolean
  rec?: boolean
  hk?: string
}

export function itemsOn(ds: ISODate): DayItem[] {
  const ws = useWorkspace()
  const st = useSettings().s as unknown as Record<string, unknown>
  const out: DayItem[] = []
  ws.tasks.forEach((t) => {
    if (t.scheduled !== ds) return
    const r = t.remId ? ws.reminder(t.remId) : undefined
    out.push({ k: 'task', id: t.id, title: t.title, time: t.time, h: ws.tagHue(t.tags[0]), done: t.done, notes: t.noteIds.length > 0, rec: !!(r && r.rec.freq !== 'none'), allDay: !t.time })
  })
  ws.events.forEach((e) => {
    if (e.date !== ds) return
    out.push({ k: 'event', id: e.id, title: e.title, time: e.allDay ? null : e.start, h: e.h, allDay: e.allDay })
  })
  ws.reminders.forEach((r) => {
    if (r.paused || !occursOn(r, ds)) return
    const hr = r.rec.freq === 'hourly'
    out.push({
      k: 'rem', id: r.id,
      title: (r.over[ds]?.title || r.title) + (hr ? ' · every ' + (r.rec.interval > 1 ? r.rec.interval + 'h' : 'hour') : ''),
      time: hr ? null : occurrenceTime(r, ds), h: CAT_HUE.reminders, done: occurrenceDone(r, ds), rec: r.rec.freq !== 'none', allDay: hr,
    })
  })
  useJournal()
    .on(ds)
    .forEach((t) => out.push({ k: 'trade', id: t.id, title: tradeTitle(t), time: t.time, h: tradeHue(t), allDay: !t.time }))
  HOLIDAYS.forEach((h) => {
    if (h.d === ds && st[h.k]) out.push({ k: 'hol', id: h.d + h.k, title: h.t, time: null, allDay: true, h: CAT_HUE.calendar, hk: h.k })
  })
  const rk = (i: DayItem) => (i.k === 'hol' ? 0 : i.k === 'rem' && i.allDay ? 3 : i.allDay ? 1 : 2)
  return out.sort((a, b) => rk(a) - rk(b) || (a.time || '').localeCompare(b.time || ''))
}

export function openDayItem(it: DayItem, ds: ISODate) {
  const a = useActions()
  if (it.k === 'task') a.openTask(it.id)
  else if (it.k === 'event') a.openEvent(it.id)
  else if (it.k === 'rem') a.openReminder(it.id, ds)
  else if (it.k === 'trade') a.openTradeEntry(it.id)
  else useUi().toast(it.title + ' · ' + fmtDate(ds), 'star')
}
