import { TODAY, addDays, fmtDuration, fmtTime, ordinal, relDate } from './date'
import { parseQuickAdd } from './quickAdd'

describe('date helpers', () => {
  it('formats times like the prototype', () => {
    expect(fmtTime('09:00')).toBe('9am')
    expect(fmtTime('14:30')).toBe('2:30pm')
    expect(fmtTime('00:05')).toBe('12:05am')
    expect(fmtTime(null)).toBe('')
  })
  it('formats durations', () => {
    expect(fmtDuration(43)).toBe('43m')
    expect(fmtDuration(135)).toBe('2h 15m')
    expect(fmtDuration(120)).toBe('2h')
    expect(fmtDuration(72 * 60)).toBe('3d')
    expect(fmtDuration(-1)).toBe('—')
  })
  it('names relative days', () => {
    expect(relDate(TODAY)).toBe('Today')
    expect(relDate(addDays(TODAY, 1))).toBe('Tomorrow')
    expect(relDate(addDays(TODAY, -1))).toBe('Yesterday')
  })
  it('adds days across month ends', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('makes ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st'])
  })
})

describe('quick add', () => {
  it('pulls date, time and tags out of the text', () => {
    const p = parseQuickAdd('Call Ravi tomorrow 4pm #AquaKart', TODAY)
    expect(p).toEqual({ title: 'Call Ravi', date: addDays(TODAY, 1), time: '16:00', tags: ['aquakart'] })
  })
  it('keeps plain numbers in the title and handles 12am', () => {
    expect(parseQuickAdd('Order 5 filters', '2026-12-10')).toEqual({ title: 'Order 5 filters', date: '2026-12-10', time: null, tags: [] })
    expect(parseQuickAdd('Deploy 12am', TODAY).time).toBe('00:00')
    expect(parseQuickAdd('Standup 9:30', TODAY).time).toBe('09:30')
  })
})
