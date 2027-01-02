/**
 * Formatting while typing (visual editor). Works on the editor's own blocks: a finished plain
 * paragraph that Gemini calls a heading, list item, to-do or quote becomes one by moving its nodes,
 * so the caret, the other blocks and every word stay where they are.
 *
 * Only paragraphs written since the note was opened, and each one only once: text that was already
 * there is left alone until Format is pressed, and a layout the person undoes never comes back.
 */
import type { Label } from './format'

const text = (el: Element) => (el.textContent ?? '').replace(/[\u00a0\u200b]/g, ' ').trim()
/** blocks around the new ones that are sent along, so a heading can be told from a list item */
const BEFORE = 6
const AFTER = 3

export interface Ask {
  lines: string[]
  /** the paragraphs the answer may change, by index in `lines` */
  targets: Map<number, { el: HTMLElement; text: string }>
}

export function createTracker(root: () => HTMLElement | null) {
  let old = new WeakSet<Element>()
  let seen = new Set<string>()
  const isPlain = (el: Element): el is HTMLElement => el.tagName === 'P' && !el.querySelector('img,.md-raw-inline')

  return {
    /** the note as opened, pasted or formatted: nothing in it is "new" */
    baseline() {
      old = new WeakSet()
      seen = new Set()
      for (const el of root()?.children ?? []) if (text(el)) old.add(el)
    },
    /** paragraphs finished since then, with their surroundings; null when there are none */
    collect(caret: Node | null): Ask | null {
      const all = [...(root()?.children ?? [])].filter((el) => text(el))
      const fresh = all.map((el, i) => isPlain(el) && !old.has(el) && !seen.has(text(el)) && !(caret && el.contains(caret)) && (i < all.length - 1 || !caret))
      const first = fresh.indexOf(true)
      if (first < 0) return null
      const from = Math.max(0, first - BEFORE)
      const part = all.slice(from, fresh.lastIndexOf(true) + 1 + AFTER)
      const targets: Ask['targets'] = new Map()
      const lines = part.map((el, i) => {
        if (fresh[from + i]) targets.set(i, { el: el as HTMLElement, text: text(el) })
        const t = el.tagName
        if (t === 'UL' || t === 'OL') return '- ' + text(el.lastElementChild ?? el)
        return (/^H[1-6]$/.test(t) ? '#'.repeat(+t[1]) + ' ' : t === 'BLOCKQUOTE' ? '> ' : '') + text(el)
      })
      return { lines, targets }
    },
    /** apply the labels; returns an undo, or null when nothing needed changing */
    apply(ask: Ask, labels: (Label | undefined)[], caret: Node | null): (() => void) | null {
      const made: HTMLElement[] = []
      for (const [i, { el, text: was }] of ask.targets) {
        const as = labels[i]
        // edited, moved into or removed while Gemini was reading: leave it for the next pause
        if (!el.isConnected || el.parentElement !== root() || el.tagName !== 'P' || text(el) !== was || (caret && el.contains(caret))) continue
        seen.add(was)
        if (!as) continue
        const doc = el.ownerDocument
        const turn = (tag: string) => {
          const x = doc.createElement(tag)
          x.append(...el.childNodes)
          return x
        }
        if (/^h[123]$/.test(as)) {
          const h = turn(as)
          el.replaceWith(h)
          made.push(h)
        } else if (as === 'li' || as === 'li2' || as === 'todo') {
          const li = turn('li')
          if (as === 'todo') {
            li.dataset.task = '0'
            const box = doc.createElement('input')
            box.type = 'checkbox'
            box.setAttribute('contenteditable', 'false')
            li.prepend(box)
          }
          const prev = el.previousElementSibling
          if (prev?.tagName === 'UL') {
            prev.append(li)
            el.remove()
          } else {
            const ul = doc.createElement('ul')
            ul.append(li)
            el.replaceWith(ul)
          }
          made.push(li)
        } else if (as === 'quote') {
          const q = doc.createElement('blockquote')
          const p = turn('p')
          q.append(p)
          el.replaceWith(q)
          made.push(q)
        }
      }
      if (!made.length) return null
      return () => made.reverse().forEach(revert)
    },
  }
}

/** back to a plain paragraph, where it stands now */
function revert(x: HTMLElement) {
  if (!x.isConnected) return
  const p = x.ownerDocument.createElement('p')
  const from = x.tagName === 'BLOCKQUOTE' && x.children.length === 1 ? x.firstElementChild! : x
  if (x.tagName === 'LI') x.querySelector(':scope > input[type="checkbox"]')?.remove()
  p.append(...from.childNodes)
  if (x.tagName !== 'LI') return x.replaceWith(p)
  const list = x.parentElement!
  const rest = [...list.children].slice([...list.children].indexOf(x) + 1)
  x.remove()
  list.after(p)
  if (rest.length) {
    const tail = list.cloneNode(false) as HTMLElement
    tail.append(...rest)
    p.after(tail)
  }
  if (!list.children.length) list.remove()
}

