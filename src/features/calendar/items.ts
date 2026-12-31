/** What the calendar shows on a day (tasks, events, reminders, trades, holidays) and the calendar's actions. */
import { useWorkspace } from '@/stores/workspace'
import { useSettings } from '@/stores/settings'
import { useTheme } from '@/stores/theme'
import { useUi } from '@/stores/ui'
import { useActions } from '@/features/actions'
import { occursOn, occurrenceDone, occurrenceTime } from '@/features/reminders/recurrence'
import { HOLIDAYS, HOLIDAY_ICON } from '@/data/seed'
import { fmtDate, fmtTime, fromMinutes, relDate, toMinutes } from '@/lib/date'
import { tagColor, tagSoft } from '@/lib/util'
import { useJournal } from '@/features/journal/store'
import { tradeHue, tradeTitle } from '@/features/journal/engine'
import { useCalendar } from './store'
import type { Holiday, ISODate } from '@/types'

/** category hues from the prototype (CATH) */
const HUE_REMINDERS = 25
const HUE_CALENDAR = 150

export type CalKind = 'task' | 'event' | 'rem' | 'trade' | 'hol'
export interface CalItem {
  k: CalKind
  id: string
  title: string
  time: string | null
  dur: number
  h: number
  allDay: boolean
  done?: boolean
  notes?: boolean
  rec?: boolean
  hk?: Holiday['k']
}

/** Everything on a day, holidays first, then all-day, timed by time, hourly reminders last. */
export function itemsOn(ds: ISODate): CalItem[] {
  const ws = useWorkspace()
  const st = useSettings().s
  const out: CalItem[] = []
  ws.tasks.forEach((t) => {
    if (t.scheduled !== ds) return
    const r = t.remId ? ws.reminder(t.remId) : undefined
    out.push({
      k: 'task', id: t.id, title: t.title, time: t.time, dur: t.dur, h: ws.tagHue(t.tags[0]), done: t.done,
      notes: t.noteIds.length > 0, rec: !!(r && r.rec.freq !== 'none'), allDay: !t.time,
    })
  })
  ws.events.forEach((e) => {
    if (e.date !== ds) return
    if (e.src === 'google' && !st.google) return
    out.push({
      k: 'event', id: e.id, title: e.title, time: e.allDay ? null : e.start, dur: e.allDay ? 0 : toMinutes(e.end) - toMinutes(e.start),
      h: e.h, allDay: e.allDay,
    })
  })
  ws.reminders.forEach((r) => {
    if (r.paused || !occursOn(r, ds)) return
    const hr = r.rec.freq === 'hourly'
    out.push({
      k: 'rem', id: r.id,
      title: (r.over[ds]?.title || r.title) + (hr ? ' · every ' + (r.rec.interval > 1 ? r.rec.interval + 'h' : 'hour') : ''),
      time: hr ? null : occurrenceTime(r, ds), dur: 20, h: HUE_REMINDERS, done: occurrenceDone(r, ds), rec: r.rec.freq !== 'none', allDay: hr,
    })
  })
  useJournal()
    .on(ds)
    .forEach((t) => out.push({ k: 'trade', id: t.id, title: tradeTitle(t), time: t.time, dur: 30, h: tradeHue(t), allDay: !t.time }))
  HOLIDAYS.forEach((h) => {
    if (h.d === ds && st[h.k]) out.push({ k: 'hol', id: h.d + h.k, title: h.t, allDay: true, time: null, dur: 0, h: HUE_CALENDAR, hk: h.k })
  })
  const rk = (i: CalItem) => (i.k === 'hol' ? 0 : i.k === 'rem' && i.allDay ? 3 : i.allDay ? 1 : 2)
  out.sort((a, b) => rk(a) - rk(b) || (a.time || '').localeCompare(b.time || ''))
  return out
}

export interface Chip {
  key: string
  title: string
  c: string
  fs: string
  time: string
  strike: string
  op: number
  dot: boolean
  dotFill: string
  icon: string
  tail: string[]
  drag: boolean
  bg: string
  fw: number
}
/** Small coloured chip for an item in month cells, all-day rows and the agenda. */
export function chip(it: CalItem, ds: ISODate, mob: boolean): Chip {
  const d = useTheme().dark
  const c = tagColor(it.h, d)
  const tail: string[] = []
  if (it.k === 'task' && it.notes) tail.push('sticky_note_2')
  if (it.k === 'task' && it.rec) tail.push('repeat')
  const b: Chip = {
    key: it.k + it.id + ds, title: it.title, c, fs: mob ? '10px' : '11.5px', time: !mob && it.time ? fmtTime(it.time) : '',
    strike: it.done ? 'line-through' : 'none', op: it.done ? 0.5 : 1, dot: false, dotFill: 'transparent', icon: '', tail,
    drag: it.k === 'task' || it.k === 'event', bg: 'transparent', fw: 500,
  }
  if (it.k === 'task') return { ...b, bg: tagSoft(it.h, d), dot: true, dotFill: it.done ? c : 'transparent' }
  if (it.k === 'event') return { ...b, bg: `oklch(${d ? 0.76 : 0.6} .14 ${it.h} / ${d ? 0.36 : 0.26})`, fw: 600 }
  if (it.k === 'rem') return { ...b, icon: it.rec ? 'repeat' : 'notifications' }
  if (it.k === 'trade') return { ...b, bg: tagSoft(it.h, d), icon: 'candlestick_chart' }
  return { ...b, bg: 'var(--fill)', icon: (it.hk && HOLIDAY_ICON[it.hk]) || 'star', c: 'var(--text2)' }
}

/** Open whatever a calendar item is. */
export function openItem(it: CalItem, ds: ISODate) {
  const a = useActions()
  if (it.k === 'task') a.openTask(it.id)
  else if (it.k === 'event') a.openEvent(it.id)
  else if (it.k === 'rem') a.openReminder(it.id, ds)
  else if (it.k === 'trade') a.openTradeEntry(it.id)
  else useUi().toast(it.title + ' · ' + fmtDate(ds), 'star')
}

/** Select the day and open the todo feature's agenda for it. */
export function openAgenda(ds: ISODate) {
  useCalendar().set({ sel: ds })
  useActions().openAgenda(ds)
}

/** Move an event to another day (and time); time null makes it all-day. */
export function moveEvent(id: string, date: ISODate, start?: string | null) {
  const ws = useWorkspace()
  const e = ws.event(id)
  if (!e) return
  let p: { date: ISODate; start?: string | null; end?: string | null; allDay?: boolean } = { date }
  if (start && !e.allDay) {
    const d = toMinutes(e.end) - toMinutes(e.start)
    p.start = start
    p.end = fromMinutes(Math.min(toMinutes(start) + d, 1439))
  }
  if (start === null) p = { date, allDay: true, start: null, end: null }
  const before = { date: e.date, start: e.start, end: e.end, allDay: e.allDay }
  ws.updEvent(id, p)
  ws.addLog('event', e.title, { k: 'event', id }, 'Moved to ' + fmtDate(date) + (p.start ? ', ' + fmtTime(p.start) : ''))
  useUi().toast('Event moved to ' + relDate(date), 'drag_pan', () => ws.updEvent(id, before))
}

/** Move a task to another day (and time); undefined keeps its time, null makes it all-day. */
export function moveTask(id: string, date: ISODate, time?: string | null) {
  const ws = useWorkspace()
  const t = ws.task(id)
  if (!t || !date) return
  if (t.scheduled === date && (time === undefined || time === t.time)) return
  const p: { scheduled: ISODate; time?: string | null } = { scheduled: date }
  if (time !== undefined) p.time = time
  const before = { scheduled: t.scheduled, time: t.time }
  ws.updTask(id, p)
  const nt = time === undefined ? t.time : time
  ws.addLog(
    'task_moved', t.title, { k: 'task', id },
    fmtDate(t.scheduled) + (t.time ? ' ' + fmtTime(t.time) : '') + ' → ' + fmtDate(date) + (nt ? ' ' + fmtTime(nt) : ''),
  )
  useUi().toast('Moved to ' + relDate(date) + (nt ? ', ' + fmtTime(nt) : ''), 'drag_pan', () => ws.updTask(id, before))
}

/** Drop the dragged item onto a day (time: undefined keep, null all-day, 'HH:MM'). */
export function dropTo(ds: ISODate, time?: string | null) {
  const d = useCalendar().takeDrag()
  if (!d) return
  if (d.k === 'task') moveTask(d.id, ds, time)
  else if (d.k === 'event') moveEvent(d.id, ds, time)
}

/** Context menu to create something on a day (and time). */
export function createMenu(e: MouseEvent, ds: ISODate, time: string | null) {
  const ui = useUi()
  const a = useActions()
  useCalendar().set({ sel: ds })
  ui.openMenu(
    e,
    [
      { icon: 'add_task', label: 'New task · ' + fmtDate(ds) + (time ? ', ' + fmtTime(time) : ''), run: () => a.newTask({ date: ds, time: time || '' }) },
      { icon: 'event', label: 'New event', run: () => a.newEvent({ date: ds, start: time || undefined }) },
      { icon: 'notification_add', label: 'New reminder', run: () => a.newReminder({ date: ds, time: time || '09:00' }) },
      ...(useJournal().ready ? [{ icon: 'candlestick_chart', label: 'Log a trade', run: () => a.newTrade({ date: ds, time: time || undefined }) }] : []),
      { sep: true },
      { icon: 'view_agenda', label: 'Open day agenda', run: () => openAgenda(ds) },
    ],
    { point: true },
  )
}
