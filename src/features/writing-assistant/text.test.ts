import { describe, expect, it } from 'vitest'
import { cpToUtf16, hash, protectedSpans, segments, utf16ToCp } from './text'
import { parseResponse, validate } from './validate'
import type { RawSuggestion } from './types'

const raw = (o: Partial<Record<keyof RawSuggestion, unknown>>): RawSuggestion => ({
  segment: 's0', start: 0, end: 0, original: '', replacement: '', category: 'spelling', explanation: '', ...o,
})

describe('offsets across Unicode', () => {
  it('converts code points to string offsets with emoji and Telugu', () => {
    const s = '🚀 తెలుగు reveiw'
    const cpStart = [...s].indexOf('r')
    const u = cpToUtf16(s, cpStart)!
    expect(s.slice(u, u + 6)).toBe('reveiw')
    expect(utf16ToCp(s, u)).toBe(cpStart)
    expect(cpToUtf16('ab', 5)).toBeNull()
    expect(cpToUtf16('ab', -1)).toBeNull()
  })
  it('splits paragraphs with their offsets and revisions', () => {
    const t = 'One line\n\nSecond one\nThird'
    const seg = segments(t)
    expect(seg.map((x) => [x.start, x.text])).toEqual([[0, 'One line'], [10, 'Second one'], [21, 'Third']])
    expect(seg[1].rev).toBe(hash('Second one'))
    expect(hash('a')).not.toBe(hash('b'))
  })
})

describe('protected text', () => {
  it('covers URLs, emails, inline code, numbers, dates and money', () => {
    const t = 'See https://x.io/a?b=1 or mail me@x.io; run `npm tset`; pay ₹1,500 on 2026-12-21 at 10:30'
    const prot = protectedSpans(t).map((p) => t.slice(p.start, p.end))
    expect(prot).toEqual(expect.arrayContaining(['https://x.io/a?b=1', 'me@x.io', '`npm tset`', '₹1,500', '2026-12-21', '10:30']))
  })
  it('in Markdown also covers code fences, link targets and block markers', () => {
    const t = '# Title\n```js\nteh code\n```\n[docs](https://x.io/teh) - [ ] item'
    const prot = protectedSpans(t, true).map((p) => t.slice(p.start, p.end))
    expect(prot.some((p) => p.includes('teh code'))).toBe(true)
    expect(prot).toEqual(expect.arrayContaining(['](https://x.io/teh)', '# ']))
  })
})

describe('validating model output (untrusted)', () => {
  const text = 'Please reveiw the frontend intergration.'
  it('keeps exact suggestions', () => {
    const v = validate(text, [raw({ start: 7, end: 13, original: 'reveiw', replacement: 'review' })], { mode: 'check' })
    expect(v).toEqual([{ start: 7, end: 13, original: 'reveiw', replacement: 'review', category: 'spelling', explanation: '' }])
  })
  it('repairs wrong offsets only when the original appears exactly once', () => {
    expect(validate(text, [raw({ start: 0, end: 3, original: 'intergration', replacement: 'integration' })], { mode: 'check' })[0].start).toBe(27)
    expect(validate('teh cat and teh dog', [raw({ start: 1, end: 2, original: 'teh', replacement: 'the' })], { mode: 'check' })).toEqual([])
  })
  it('drops malformed, unchanged, unknown, overlapping and oversized items', () => {
    const v = validate(
      text,
      [
        null as unknown as RawSuggestion,
        raw({ original: 7, replacement: 'x' }),
        raw({ start: 7, end: 13, original: 'reveiw', replacement: 'reveiw' }),
        raw({ start: 7, end: 13, original: 'reveiw', replacement: 'review', category: 'delete-everything' }),
        raw({ start: 7, end: 13, original: 'reveiw', replacement: 'review' }),
        raw({ start: 7, end: 17, original: 'reveiw the', replacement: 'review the' }),
        raw({ start: 18, end: 26, original: 'frontend', replacement: 'x'.repeat(500) }),
        raw({ start: 18, end: 26, original: 'frontend', replacement: 'front\u202eend' }),
      ],
      { mode: 'check' },
    )
    expect(v.map((x) => x.original)).toEqual(['reveiw'])
  })
  it('never touches protected text', () => {
    const t = 'Open https://exmaple.com now'
    const v = validate(t, [raw({ start: 13, end: 20, original: 'exmaple', replacement: 'example' })], { mode: 'check', protect: protectedSpans(t) })
    expect(v).toEqual([])
  })
  it('refuses line breaks in single-line fields', () => {
    expect(validate('a teh b', [raw({ start: 2, end: 5, original: 'teh', replacement: 'the\nx' })], { mode: 'check', singleLine: true })).toEqual([])
  })
  it('reads the explanation as short plain text', () => {
    const v = validate(text, [raw({ start: 7, end: 13, original: 'reveiw', replacement: 'review', explanation: '  Spelling\n\nmistake  ' + 'x'.repeat(300) })], { mode: 'check' })
    expect(v[0].explanation.startsWith('Spelling mistake')).toBe(true)
    expect(v[0].explanation.length).toBeLessThanOrEqual(160)
  })
  it('rejects a response that is not the agreed shape', () => {
    expect(() => parseResponse({ nope: true })).toThrow()
    expect(() => parseResponse(null)).toThrow()
    expect(parseResponse({ provider: 'anthropic', model: 'claude-haiku-5-5', suggestions: [] }).model).toBe('claude-haiku-5-5')
  })
})
