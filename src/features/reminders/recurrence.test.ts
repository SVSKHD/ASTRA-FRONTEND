import { makeReminder } from '@/data/seed'
import { endLabel, nextOccurrence, occursOn, recurrenceLabel } from './recurrence'

const rem = (o: Parameters<typeof makeReminder>[2]) => makeReminder('rx' + Math.random(), 'Test', o)

describe('reminder recurrence', () => {
  it('one-time reminders occur only on their date', () => {
    const r = rem({ date: '2026-12-10' })
    expect(occursOn(r, '2026-12-10')).toBe(true)
    expect(occursOn(r, '2026-12-11')).toBe(false)
  })
  it('weekdays skip weekends', () => {
    const r = rem({ date: '2026-12-01', rec: { freq: 'weekdays' } })
    expect(occursOn(r, '2026-12-04')).toBe(true) // Friday
    expect(occursOn(r, '2026-12-05')).toBe(false) // Saturday
  })
  it('weekly on chosen days with an interval', () => {
    const r = rem({ date: '2026-11-30', rec: { freq: 'weekly', days: [1, 3], interval: 2 } }) // Mon 30 Nov
    expect(occursOn(r, '2026-12-02')).toBe(true) // Wed same week
    expect(occursOn(r, '2026-12-07')).toBe(false) // Mon next week (skipped)
    expect(occursOn(r, '2026-12-14')).toBe(true)
    expect(recurrenceLabel(r)).toBe('Every 2 weeks · Mon, Wed')
  })
  it('monthly on a day of the month', () => {
    const r = rem({ date: '2026-10-04', rec: { freq: 'monthly', monthDay: 4 } })
    expect(occursOn(r, '2026-12-04')).toBe(true)
    expect(occursOn(r, '2026-12-05')).toBe(false)
    expect(recurrenceLabel(r)).toBe('Monthly on the 4th')
  })
  it('respects end dates, end counts and skips', () => {
    const until = rem({ date: '2026-12-01', rec: { freq: 'daily', end: { type: 'on', date: '2026-12-03', count: 10 } } })
    expect(occursOn(until, '2026-12-03')).toBe(true)
    expect(occursOn(until, '2026-12-04')).toBe(false)
    expect(endLabel(until)).toBe(' · until Thu 3 Dec')
    const count = rem({ date: '2026-12-01', rec: { freq: 'daily', end: { type: 'after', date: '', count: 3 } } })
    expect(occursOn(count, '2026-12-03')).toBe(true)
    expect(occursOn(count, '2026-12-04')).toBe(false)
    const skipped = rem({ date: '2026-12-01', rec: { freq: 'daily' }, skip: ['2026-12-02'] })
    expect(occursOn(skipped, '2026-12-02')).toBe(false)
    expect(nextOccurrence(skipped, '2026-12-01')).toBe('2026-12-03')
  })
})
