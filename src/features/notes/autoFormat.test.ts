import { describe, expect, it } from 'vitest'
import { createTracker } from './autoFormat'
import { editorToMd, mdToEditor } from './mdVisual'

const setup = (md = '') => {
  const root = document.createElement('div')
  root.innerHTML = mdToEditor(md) || '<p><br></p>'
  document.body.append(root)
  const t = createTracker(() => root)
  t.baseline()
  const type = (...ps: string[]) => ps.map((x) => {
    const p = document.createElement('p')
    p.textContent = x
    root.append(p)
    return p
  })
  return { root, t, type }
}

describe('formatting while typing', () => {
  it('reshapes finished paragraphs, keeps the one with the caret, and can be undone', () => {
    const { root, t, type } = setup()
    const [, , , last] = type('our goals', 'ship it', 'rest', 'still typ')
    const caret = last.firstChild
    const ask = t.collect(caret)!
    expect(ask.lines).toEqual(['our goals', 'ship it', 'rest', 'still typ'])
    expect([...ask.targets.keys()]).toEqual([0, 1, 2])
    const undo = t.apply(ask, ['h2', 'li', 'todo', 'h1'], caret)!
    expect(editorToMd(root)).toBe('## our goals\n\n- ship it\n- [ ] rest\n\nstill typ')
    expect(last.isConnected && last.firstChild === caret).toBe(true)
    undo()
    expect(editorToMd(root)).toBe('our goals\n\nship it\n\nrest\n\nstill typ')
    expect(t.collect(caret)).toBeNull() // undone: never asked again
  })
  it('leaves text that was already in the note alone', () => {
    const { t, type } = setup('old one\n\nold two')
    expect(t.collect(null)).toBeNull()
    type('new')
    const ask = t.collect(null)!
    expect(ask.lines).toEqual(['old one', 'old two', 'new'])
    expect([...ask.targets.keys()]).toEqual([2])
  })
  it('skips a paragraph edited while Gemini was reading', () => {
    const { root, t, type } = setup()
    const [a] = type('goals', 'x')
    const ask = t.collect(null)!
    a.textContent = 'goals and more'
    expect(t.apply(ask, ['h2', 'p'], null)).toBeNull()
    expect(editorToMd(root)).toBe('goals and more\n\nx')
    expect(t.collect(null)).not.toBeNull()
  })
})
