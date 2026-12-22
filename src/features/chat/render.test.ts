import { detect, hasMath, render } from './render'

describe('chat rendering', () => {
  it('turns an HTML document into an artifact card, keeps short code inline', () => {
    const t = 'Here:\n\n```html\n<!doctype html><title>Counter</title><p>x</p>\n```\n\nand `a` plus\n\n```ts\nconst a = 1\n```'
    const r = render(t, false)
    expect(r.artifacts).toHaveLength(1)
    expect(r.artifacts[0]).toMatchObject({ kind: 'html', title: 'Counter', complete: true })
    expect(r.html).toContain('data-artifact="0"')
    expect(r.html).toContain('const')
  })
  it('long code becomes a code artifact; JSON and CSV become data artifacts', () => {
    const code = Array.from({ length: 15 }, (_, i) => `line${i}()`).join('\n')
    expect(detect('```py\ndef go():\n' + code + '\n```', false).artifacts[0]).toMatchObject({ kind: 'code', title: 'go (py)' })
    expect(detect('```csv\na,b\n1,2\n```', false).artifacts[0].kind).toBe('table')
  })
  it('an unclosed artifact block while streaming is shown as being written', () => {
    const a = detect('```html\n<!doctype html>\n<div>', true).artifacts
    expect(a[0]).toMatchObject({ kind: 'html', complete: false })
    expect(detect('```html\n<!doctype html>\n<div>', false).artifacts).toHaveLength(0)
  })
  it('math is found; dollars in code and prices are left alone; nothing unescaped', () => {
    expect(hasMath('energy $E = mc^2$')).toBe(true)
    expect(hasMath('costs $5 and $10')).toBe(false)
    const r = render('price `$HOME` and <script>alert(1)</script>', false)
    expect(r.html).toContain('$HOME')
    expect(r.html).not.toContain('<script>')
  })
})

import { diffWords } from './diff'
describe('compare diff', () => {
  it('marks words found in only one answer; shared % counts words, not spaces', () => {
    const d = diffWords('Gold is at 2650 today.', 'Gold is at 2700 today.')
    expect(d.a.filter((x) => x.kind === 'a').map((x) => x.t)).toEqual(['2650'])
    expect(d.b.filter((x) => x.kind === 'b').map((x) => x.t)).toEqual(['2700'])
    expect(d.shared).toBe(80)
    expect(diffWords('same words', 'same words').shared).toBe(100)
  })
})
