/** Reminder recurrence rules: which days a reminder occurs on, and labels for them. */
import { DOW, MON, addDays, fmtDate, ordinal, parseISO } from '@/lib/date'
import type { ISODate, Reminder } from '@/types'

/** Does the recurrence pattern match this day (ignoring start/end/skips)? */
export function matches(r: Reminder, ds: ISODate): boolean {
  const c = r.rec
  const n = Math.max(1, +c.interval || 1)
  const d = parseISO(ds)
  const s = parseISO(r.date)
  const dd = Math.round((d.getTime() - s.getTime()) / 864e5)
  const months = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth()
  switch (c.freq) {
    case 'hourly':
      return true
    case 'daily':
      return dd % n === 0
    case 'weekdays':
      return d.getDay() > 0 && d.getDay() < 6
    case 'weekly': {
      const days = c.days.length ? c.days : [s.getDay()]
      return days.includes(d.getDay()) && Math.floor((dd + s.getDay()) / 7) % n === 0
    }
    case 'monthly':
      return d.getDate() === (+(c.monthDay ?? 0) || s.getDate()) && months % n === 0
    case 'yearly':
      return d.getDate() === s.getDate() && d.getMonth() === s.getMonth() && (d.getFullYear() - s.getFullYear()) % n === 0
    case 'custom':
      if (c.unit === 'week') return dd % (7 * n) === 0
      if (c.unit === 'month') return d.getDate() === s.getDate() && months % n === 0
      return dd % n === 0
  }
  return false
}

const lastCache = new Map<string, ISODate | null>()
/** Last occurrence for "ends after N times" series. */
export function lastOccurrence(r: Reminder): ISODate | null {
  const k = r.id + r.date + JSON.stringify(r.rec)
  if (lastCache.has(k)) return lastCache.get(k)!
  let c = 0
  let ds = r.date
  let last: ISODate | null = null
  for (let i = 0; i < 1500 && c < (+r.rec.end.count || 1); i++) {
    if (matches(r, ds)) {
      c++
      last = ds
    }
    ds = addDays(ds, 1)
  }
  lastCache.set(k, last)
  return last
}

/** Does the reminder have an occurrence on this day? */
export function occursOn(r: Reminder, ds: ISODate): boolean {
  if (r.skip.includes(ds) || ds < r.date) return false
  const c = r.rec
  if (c.freq === 'none') return ds === r.date
  if (c.end.type === 'on' && c.end.date && ds > c.end.date) return false
  if (c.end.type === 'after') {
    const l = lastOccurrence(r)
    if (l && ds > l) return false
  }
  return matches(r, ds)
}

/** Time of the occurrence on this day (snoozes override the series time). */
export const occurrenceTime = (r: Reminder, ds: ISODate) => r.over[ds]?.time || r.time
/** Is the occurrence on this day completed? */
export const occurrenceDone = (r: Reminder, ds: ISODate) => (r.rec.freq === 'none' ? r.done : r.doneOcc.includes(ds))

/** Next occurrence after (or on, with inclusive) a day, within ~13 months. */
export function nextOccurrence(r: Reminder, from: ISODate, inclusive = false): ISODate | null {
  for (let i = inclusive ? 0 : 1; i < 400; i++) {
    const ds = addDays(from, i)
    if (occursOn(r, ds)) return ds
  }
  return null
}

/** "Weekly · Mon, Wed, Fri", "Monthly on the 4th", … */
export function recurrenceLabel(r: Reminder): string {
  const c = r.rec
  const n = +c.interval || 1
  switch (c.freq) {
    case 'hourly':
      return n > 1 ? `Every ${n} hours` : 'Hourly'
    case 'daily':
      return n > 1 ? `Every ${n} days` : 'Daily'
    case 'weekdays':
      return 'Weekdays'
    case 'weekly': {
      const d = (c.days.length ? c.days : [parseISO(r.date).getDay()]).slice().sort().map((x) => DOW[x]).join(', ')
      return (n > 1 ? `Every ${n} weeks · ` : 'Weekly · ') + d
    }
    case 'monthly':
      return (n > 1 ? `Every ${n} months` : 'Monthly') + ' on the ' + ordinal(+(c.monthDay ?? 0) || parseISO(r.date).getDate())
    case 'yearly': {
      const d = parseISO(r.date)
      return `Yearly on ${d.getDate()} ${MON[d.getMonth()]}`
    }
    case 'custom':
      return `Every ${n} ${c.unit || 'day'}${n > 1 ? 's' : ''}`
  }
  return ''
}

/** " · until Wed 3 Dec" / " · 10 times" */
export function endLabel(r: Reminder): string {
  const e = r.rec.end
  if (r.rec.freq === 'none') return ''
  return e.type === 'on' && e.date ? ' · until ' + fmtDate(e.date) : e.type === 'after' ? ` · ${e.count} times` : ''
}
