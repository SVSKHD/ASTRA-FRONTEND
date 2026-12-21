/**
 * contenteditable editors (rich note body, visual Markdown). The text is read from the DOM as
 * blocks joined with line breaks; code, raw Markdown blocks and non-editable parts are skipped.
 * Underlines use the CSS Custom Highlight API: the browser paints ranges without a single element
 * being added to the document, so no suggestion markup can ever reach the saved HTML or Markdown.
 * (Without that API there are no underlines; the suggestions still open from the assistant button.)
 * Replacements go through the editor's own editing path on the exact text range, so bold, links,
 * lists and the rest of the document are left as they are.
 */
import type { Suggestion } from '../types'
import type { EditorAdapter } from './types'
import { setHighlights } from './highlights'

const BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|TR|TD|TH|UL|OL|TABLE|SECTION|ARTICLE|HEADER|FOOTER|FIGCAPTION|DT|DD)$/
const SKIP = 'pre, code, [contenteditable="false"], .md-raw, .md-raw-inline, script, style'

interface Chunk {
  node: Text
  start: number
  len: number
}

export function richAdapter(root: HTMLElement, key: string): EditorAdapter {
  let chunks: Chunk[] = []
  let value = ''

  /** Walk the editor: text nodes in order, a line break between blocks and at <br>. */
  function read() {
    chunks = []
    let out = ''
    const brk = () => {
      if (out && !out.endsWith('\n')) out += '\n'
    }
    const walk = (n: Node) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const t = (n as Text).data
        if (t) {
          chunks.push({ node: n as Text, start: out.length, len: t.length })
          out += t
        }
        return
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return
      const e = n as HTMLElement
      if (e !== root && e.matches(SKIP)) {
        brk()
        return
      }
      if (e.tagName === 'BR') return void (out += '\n')
      const block = e !== root && BLOCK.test(e.tagName)
      if (block) brk()
      for (const c of Array.from(e.childNodes)) walk(c)
      if (block) brk()
    }
    walk(root)
    value = out
    return out
  }

  /** text offset → (node, offset) */
  function point(at: number, end: boolean): [Text, number] | null {
    for (const c of chunks) {
      if (at > c.start + c.len || at < c.start) continue
      if (at === c.start + c.len && !end && chunks[chunks.indexOf(c) + 1]?.start === at) continue
      return [c.node, at - c.start]
    }
    return null
  }
  function range(start: number, end: number): Range | null {
    read()
    const a = point(start, false)
    const b = point(end, true)
    if (!a || !b) return null
    const r = document.createRange()
    r.setStart(a[0], a[1])
    r.setEnd(b[0], b[1])
    return r
  }
  /** (node, offset) → text offset */
  function offsetOf(node: Node, off: number): number | null {
    read()
    if (node.nodeType === Node.TEXT_NODE) {
      const c = chunks.find((x) => x.node === node)
      return c ? c.start + Math.min(off, c.len) : null
    }
    // an element boundary: the start of the first text after it
    const r = document.createRange()
    r.setStart(node, off)
    for (const c of chunks) {
      if (r.comparePoint(c.node, 0) >= 0) return c.start
    }
    return value.length
  }
  function sel(): { start: number; end: number } | null {
    const s = globalThis.getSelection?.()
    if (!s || !s.rangeCount || !root.contains(s.anchorNode)) return null
    const r = s.getRangeAt(0)
    const a = offsetOf(r.startContainer, r.startOffset)
    const b = offsetOf(r.endContainer, r.endOffset)
    return a == null || b == null ? null : { start: Math.min(a, b), end: Math.max(a, b) }
  }

  return {
    el: root,
    kind: 'rich',
    text: () => read(),
    caret() {
      const s = sel()
      return s && s.start === s.end ? s.start : null
    },
    selection() {
      const s = sel()
      return s && s.end > s.start ? s : null
    },
    rect(start, end) {
      const r = range(start, end)
      const b = typeof r?.getBoundingClientRect === 'function' ? r.getBoundingClientRect() : null
      return b && (b.width || b.height) ? b : root.getBoundingClientRect()
    },
    place(at) {
      const r = range(at, at)
      root.focus({ preventScroll: true })
      const s = globalThis.getSelection?.()
      if (r && s) {
        s.removeAllRanges()
        s.addRange(r)
      }
    },
    replace(start, end, text) {
      const r = range(start, end)
      if (!r || r.toString() !== value.slice(start, end)) return false
      const before = value
      const s = globalThis.getSelection?.()
      root.focus({ preventScroll: true })
      s?.removeAllRanges()
      s?.addRange(r)
      let ok = false
      try {
        ok = !!document.execCommand?.('insertText', false, text)
      } catch {
        ok = false
      }
      if (!ok) {
        r.deleteContents()
        r.insertNode(document.createTextNode(text))
        root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
      }
      const now = read()
      return now === before.slice(0, start) + text + before.slice(end)
    },
    decorate(list) {
      const ranges: { category: string; range: Range }[] = []
      for (const s of list) {
        const r = range(s.absStart, s.absEnd)
        if (r && r.toString() === s.original) ranges.push({ category: s.category, range: r })
      }
      setHighlights(key, ranges)
    },
    sync() {},
    destroy() {
      setHighlights(key, [])
    },
  }
}
