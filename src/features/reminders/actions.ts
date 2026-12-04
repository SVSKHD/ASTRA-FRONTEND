/**
 * Reminder behaviour: complete / snooze / pause, and saving or deleting with a scope
 * for recurring series. Exported so the todo list and other features can reuse it.
 */
import { useWorkspace } from '@/stores/workspace'
import { useUi } from '@/stores/ui'
import { useActions } from '@/features/actions'
import { makeReminder } from '@/data/seed'
import { TODAY, addDays, fmtDate, fmtTime, fromMinutes, hm, nowStamp, relDate, toISO, toMinutes } from '@/lib/date'
import { uid } from '@/lib/util'
import { occurrenceTime, recurrenceLabel } from './recurrence'
import type { ISODate, ItemLink, Recurrence, Reminder } from '@/types'

const ws = () => useWorkspace()

/** Mark a reminder (or one occurrence of a series) done. */
export function completeReminder(id: string, ds: ISODate) {
  const w = ws()
  const r = w.reminder(id)
  if (!r) return
  const once = r.rec.freq === 'none'
  if (once) w.updRem(id, { done: true, doneAt: nowStamp() })
  else w.updRem(id, { doneOcc: [...r.doneOcc, ds] })
  w.addLog('rem_done', r.title, { k: 'rem', id }, once ? 'Completed' : 'Occurrence on ' + fmtDate(ds) + ' · series continues')
  useUi().toast(once ? 'Reminder completed' : 'Done for ' + relDate(ds) + ' · series continues', 'task_alt')
}

export function uncompleteReminder(id: string, ds: ISODate | null) {
  const w = ws()
  const r = w.reminder(id)
  if (!r) return
  if (r.rec.freq === 'none') w.updRem(id, { done: false, doneAt: null })
  else w.updRem(id, { doneOcc: r.doneOcc.filter((x) => x !== ds) })
}

export interface SnoozeOption {
  l?: string
  /** minutes from now */
  m?: number
  /** minutes after the occurrence time */
  rel?: number
  /** today at this time */
  at?: string
  /** tomorrow 9am */
  tom?: boolean
}

/** Move a reminder occurrence later. One-time reminders move; series get an override or a one-off copy. */
export function snoozeReminder(id: string, ds: ISODate, o: SnoozeOption) {
  const w = ws()
  const r = w.reminder(id)
  if (!r) return
  let nd = ds
  let nt: string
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
  if (r.rec.freq === 'none') w.updRem(id, { date: nd, time: nt })
  else if (nd === ds) w.updRem(id, { over: { ...r.over, [ds]: { ...(r.over[ds] || {}), time: nt } } })
  else {
    w.updRem(id, { skip: [...r.skip, ds] })
    const c = makeReminder(uid('r'), r.title, { desc: r.desc, date: nd, time: nt, priority: r.priority, link: r.link, created: nowStamp() })
    w.reminders = [...w.reminders, c]
  }
  w.addLog('rem_snoozed', r.title, { k: 'rem', id }, 'Snoozed to ' + relDate(nd) + ', ' + fmtTime(nt))
  useUi().toast('Snoozed to ' + relDate(nd) + ', ' + fmtTime(nt), 'snooze')
}

/** Snooze choices next to the clicked button. */
export function openSnoozeMenu(e: MouseEvent, id: string, ds: ISODate) {
  const o: SnoozeOption[] = [{ l: '10 minutes', m: 10 }, { l: '1 hour', m: 60 }, { l: 'This evening, 6pm', at: '18:00' }, { l: 'Tomorrow, 9am', tom: true }]
  useUi().openMenu(e, o.map((x) => ({ icon: 'snooze', label: x.l, run: () => snoozeReminder(id, ds, x) })))
}

export function togglePauseReminder(id: string) {
  const w = ws()
  const r = w.reminder(id)
  if (!r) return
  w.updRem(id, { paused: !r.paused })
  w.addLog('rem_rec', r.title, { k: 'rem', id }, r.paused ? 'Resumed' : 'Paused')
  useUi().toast(r.paused ? 'Reminder resumed' : 'Reminder paused', r.paused ? 'play_circle' : 'pause_circle')
}

/** Label, icon and opener for what a reminder is linked to. */
export function linkInfo(l: ItemLink | null): { icon: string; label: string; open: () => void } | null {
  if (!l) return null
  const w = ws()
  const a = useActions()
  if (l.k === 'task') {
    const t = w.task(l.id)
    return t ? { icon: 'task_alt', label: t.title, open: () => a.openTask(t.id) } : null
  }
  if (l.k === 'note') {
    const n = w.note(l.id)
    return n ? { icon: 'sticky_note_2', label: n.title || 'Untitled note', open: () => a.openNote(n.id) } : null
  }
  if (l.k === 'event') {
    const e = w.event(l.id)
    return e ? { icon: 'event', label: e.title, open: () => a.openEvent(e.id) } : null
  }
  return null
}

export type Scope = 'one' | 'future' | 'all'
/** What the edit dialog saves. */
export interface ReminderData {
  title: string
  desc: string
  time: string
  rec: Recurrence
  priority: Reminder['priority']
  notify: string[]
  link: ItemLink | null
  date: ISODate
}

/** Create a reminder; links the task back when linked to one. */
export function createReminder(data: ReminderData): Reminder {
  const w = ws()
  const id = uid('r')
  const r = makeReminder(id, data.title, { ...data, created: nowStamp() })
  w.reminders = [...w.reminders, r]
  if (data.link && data.link.k === 'task') w.updTask(data.link.id, { remId: id })
  w.addLog('rem_created', r.title, { k: 'rem', id }, data.rec.freq === 'none' ? fmtDate(data.date) + ', ' + fmtTime(data.time) : recurrenceLabel(r))
  useUi().toast('Reminder created', 'notifications')
  return r
}

/** Apply an edit to one occurrence, this and following (splits the series), or the whole series. */
export function applyEdit(id: string, scope: Scope, data: ReminderData, occ?: ISODate | null) {
  const w = ws()
  const r = w.reminder(id)
  if (!r) return
  const rc = JSON.stringify(r.rec) !== JSON.stringify(data.rec)
  if (scope === 'one' && occ) {
    w.updRem(id, { over: { ...r.over, [occ]: { title: data.title, time: data.time } } })
    w.addLog('rem_rec', r.title, { k: 'rem', id }, 'Edited only the occurrence on ' + fmtDate(occ))
  } else if (scope === 'future' && occ) {
    w.updRem(id, { rec: { ...r.rec, end: { ...r.rec.end, type: 'on', date: addDays(occ, -1) } } })
    const n = makeReminder(uid('r'), data.title, { ...data, date: occ, created: nowStamp(), doneOcc: r.doneOcc.filter((d) => d >= occ) })
    w.reminders = [...w.reminders, n]
    w.addLog('rem_rec', data.title, { k: 'rem', id: n.id }, 'Split series from ' + fmtDate(occ) + ' · ' + recurrenceLabel(n))
  } else {
    const start = r.rec.freq !== 'none' && occ && data.date === occ ? r.date : data.date
    const nr: Reminder = { ...r, ...data, date: start }
    w.updRem(id, { ...data, date: start })
    if (rc) w.addLog('rem_rec', data.title, { k: 'rem', id }, (recurrenceLabel(r) || 'One-time') + ' → ' + (recurrenceLabel(nr) || 'One-time'))
  }
  useUi().toast('Reminder updated', 'notifications')
}

/** Delete: recurring occurrences ask for a scope first. */
export function askDeleteReminder(id: string, ds: ISODate | null) {
  const r = ws().reminder(id)
  if (!r) return
  if (r.rec.freq !== 'none' && ds) {
    useUi().open('scope', { kind: 'delete', id, occ: ds })
    return
  }
  applyDelete(id, 'all')
}

export function applyDelete(id: string, scope: Scope, occ?: ISODate | null) {
  const w = ws()
  const ui = useUi()
  const r = w.reminder(id)
  if (!r) return
  if (scope === 'one' && occ) w.updRem(id, { skip: [...r.skip, occ] })
  else if (scope === 'future' && occ) w.updRem(id, { rec: { ...r.rec, end: { ...r.rec.end, type: 'on', date: addDays(occ, -1) } } })
  else {
    w.reminders = w.reminders.filter((x) => x.id !== id)
    w.tasks = w.tasks.map((t) => (t.remId === id ? { ...t, remId: null } : t))
    ui.close('remEdit')
  }
  w.addLog(
    'rem_rec', r.title, { k: 'rem', id },
    scope === 'one' && occ ? 'Deleted occurrence on ' + fmtDate(occ) : scope === 'future' && occ ? 'Deleted from ' + fmtDate(occ) + ' onward' : 'Deleted reminder',
  )
  ui.toast('Reminder deleted', 'delete')
}
