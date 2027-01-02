import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { build, formatLocal, inserted, parse, sameWords } from './format'
import { batches, formatWithGemini, readLabels, resetGemini } from './formatAi'
import { htmlToMd } from './pasteHtml'

const h = vi.hoisted(() => ({ providers: vi.fn(), del: vi.fn(), chat: vi.fn() }))
vi.mock('@/services/aiWorkspace', () => ({ aiAvailable: () => true, aiWorkspace: { providers: h.providers, deleteConversation: h.del } }))
vi.mock('@/services/aiChat', () => ({ streamChat: h.chat }))

describe('formatLocal', () => {
  it('lays out bullets, numbers, checklists and headings', () => {
    expect(formatLocal('Release plan\n\n• build\n• test\n\n1) tag\n2) push\n\n☐ tell the team\n☑ write notes')).toBe('## Release plan\n\n- build\n- test\n\n1. tag\n2. push\n\n- [ ] tell the team\n- [x] write notes')
  })
  it('keeps separate lines apart and joins wrapped ones', () => {
    expect(formatLocal('Name: Astra\nOwner: me')).toBe('Name: Astra\n\nOwner: me')
    expect(formatLocal('This sentence was wrapped by the mail program at some\nwidth and goes on here.')).toBe('This sentence was wrapped by the mail program at some width and goes on here.')
  })
  it('turns spreadsheet rows into a table and code lines into a code block', () => {
    expect(formatLocal('Symbol\tP/L\nXAUUSD\t120')).toBe('| Symbol | P/L |\n|---|---|\n| XAUUSD | 120 |')
    expect(formatLocal('const a = 1;\n  run(a);')).toBe('```\nconst a = 1;\n  run(a);\n```')
  })
  it('never lets the editor renumber: a number out of order stays as text', () => {
    expect(formatLocal('3. three\n4. four')).toBe('3) three\n\n4) four')
  })
  it('leaves Markdown that is already formatted alone', () => {
    const md = '# T\n\n- a\n  - b\n    - c\n- [x] d\n\n1. one\n  - sub\n2. two\n\n> q\n> r\n\n```ts\nx  = 1\n\ny\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\ntext **bold**'
    expect(formatLocal(md)).toBe(md)
  })
  it('keeps every word whatever the labels say', () => {
    const src = 'Intro\n1. One\n7. Seven\n- x\n\nfoo bar\n\tcode();\n[x] done\na\tb\nc\td'
    for (const l of ['h1', 'p', '+', 'li', 'li2', 'todo', 'quote', 'code'] as const) expect(sameWords(src, build(parse(src), parse(src).map(() => l)))).toBe(true)
  })
  it('finds what a paste inserted', () => {
    const at = (b: string, a: string) => a.slice(inserted(b, a).from, inserted(b, a).to)
    expect(at('', 'new')).toBe('new')
    expect(at('one\n\ntwo', 'one\n\nnew\n\n- x\n\ntwo').trim()).toBe('new\n\n- x')
    expect(at('- a', '- a\n- b').trim()).toBe('- b')
  })
})

describe('htmlToMd', () => {
  it('keeps headings, lists, links and tables of a copied page', () => {
    const html = '<article><h2>Plan</h2><section><p>See <a href="https://x.io">docs</a></p><ul><li>one</li><li><b>two</b></li></ul></section><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table></article>'
    expect(htmlToMd(html, 'Plan\nSee docs\none\ntwo\na\tb\n1\t2')).toBe('## Plan\n\nSee [docs](https://x.io)\n\n- one\n- **two**\n\n| a | b |\n|---|---|\n| 1 | 2 |')
  })
  it('is not used when the page holds other words than the plain text, or has no structure', () => {
    expect(htmlToMd('<h1>Hi</h1><p>hidden</p>', 'Hi')).toBeNull()
    expect(htmlToMd('<div><span>const a</span></div>', 'const a')).toBeNull()
  })
})

describe('formatWithGemini', () => {
  const google = { id: 'google', configured: true, models: [{ id: 'gemini-pro' }, { id: 'gemini-flash' }] }
  beforeEach(() => {
    setActivePinia(createPinia())
    resetGemini()
    h.providers.mockReset().mockResolvedValue({ providers: [google] })
    h.del.mockReset().mockResolvedValue(undefined)
    h.chat.mockReset()
  })
  const answers = (t: string) =>
    h.chat.mockImplementation(async function* () {
      yield { meta: { conversationId: 'c1' } }
      yield { text: t }
    })

  it('uses only the labels, asks Gemini without tools and removes the conversation', async () => {
    answers('1 h2\n2 p\n3 li\n4 li')
    const r = await formatWithGemini('goals\nContact Ravi at 9848022338\nship it\nrest')
    expect(r.md).toBe('## goals\n\nContact Ravi at 9848022338\n\n- ship it\n- rest')
    expect(h.chat.mock.calls[0][0]).toMatchObject({ provider: 'google', model: 'gemini-flash', tools: 'none' })
    expect(h.chat.mock.calls[0][0].workspace).toBeUndefined()
    expect(h.del).toHaveBeenCalledWith('c1')
  })
  it('refuses an answer that is not labels, and a server without Gemini', async () => {
    answers('Here is your formatted note: [NAME] …')
    await expect(formatWithGemini('a\nb')).rejects.toThrow('could not be used')
    expect(h.del).toHaveBeenCalled()
    resetGemini()
    h.providers.mockResolvedValue({ providers: [{ ...google, configured: false }] })
    await expect(formatWithGemini('a\nb')).rejects.toThrow('isn’t set up')
    expect(h.chat).toHaveBeenCalledTimes(1)
  })
  it('splits long notes and ignores labels out of range', () => {
    const lines = parse(Array(600).fill('x'.repeat(100)).join('\n'))
    const b = batches(lines)
    expect(b.length).toBeGreaterThan(2)
    expect(b[b.length - 1][1]).toBe(600)
    expect(readLabels('0 p\n2: h1\n9 li\nnope', 2)).toEqual([undefined, 'h1'])
  })
})
