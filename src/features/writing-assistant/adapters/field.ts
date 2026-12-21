/**
 * Plain <input> and <textarea>: the field stays a native field (selection, copy and paste, undo
 * and redo, IME, accessibility untouched). Underlines are drawn by a "mirror": an absolutely
 * positioned, click-through copy of the text laid out exactly like the field, with transparent
 * text and only the underlines visible. It sits next to the field in the same container, so it
 * scrolls and stacks with it, and it is never part of the value.
 */
import type { Suggestion } from '../types'
import type { EditorAdapter } from './types'

type Field = HTMLInputElement | HTMLTextAreaElement

const COPY = [
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'letterSpacing', 'wordSpacing', 'lineHeight',
  'textTransform', 'textIndent', 'textAlign', 'direction', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing',
] as const

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function fieldAdapter(el: Field): EditorAdapter {
  const multi = el instanceof HTMLTextAreaElement
  let mirror: HTMLDivElement | null = null
  let list: Suggestion[] = []
  let ro: ResizeObserver | undefined

  function ensureMirror() {
    if (mirror || !el.parentElement) return mirror
    mirror = document.createElement('div')
    mirror.className = 'wa-mirror'
    mirror.setAttribute('aria-hidden', 'true')
    mirror.setAttribute('data-wa-mirror', '')
    el.insertAdjacentElement('afterend', mirror)
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => sync())
      ro.observe(el)
    }
    el.addEventListener('scroll', sync, { passive: true })
    return mirror
  }

  function layout() {
    if (!mirror) return
    const cs = getComputedStyle(el)
    const st = mirror.style
    for (const k of COPY) (st as unknown as Record<string, string>)[k] = cs[k]
    st.borderStyle = 'solid'
    st.borderColor = 'transparent'
    st.left = el.offsetLeft + 'px'
    st.top = el.offsetTop + 'px'
    st.width = el.offsetWidth + 'px'
    st.height = el.offsetHeight + 'px'
    st.whiteSpace = multi ? 'pre-wrap' : 'pre'
    st.overflowWrap = multi ? 'break-word' : 'normal'
    if (!multi) {
      // a single-line input centres its line vertically
      st.lineHeight = cs.lineHeight === 'normal' ? `${el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)}px` : cs.lineHeight
      st.display = 'flex'
      st.alignItems = 'center'
    }
  }

  function render() {
    if (!mirror) return
    const v = el.value
    let html = ''
    let at = 0
    for (const s of list) {
      if (s.absStart < at || s.absEnd > v.length) continue
      html += esc(v.slice(at, s.absStart)) + `<span class="wa-mark wa-${s.category}" data-wa-id="${s.id}">${esc(v.slice(s.absStart, s.absEnd))}</span>`
      at = s.absEnd
    }
    html += esc(v.slice(at)) + (multi ? '\u200b' : '')
    mirror.innerHTML = multi ? html : `<span class="wa-line">${html}</span>`
  }

  function sync() {
    if (!mirror) return
    layout()
    mirror.scrollTop = el.scrollTop
    mirror.scrollLeft = el.scrollLeft
    const line = mirror.firstElementChild as HTMLElement | null
    if (!multi && line) line.style.transform = `translateX(${-el.scrollLeft}px)`
  }

  function setValue(start: number, end: number, text: string): boolean {
    const before = el.value
    try {
      el.focus({ preventScroll: true })
      el.setSelectionRange(start, end)
      // through the browser's editing path: keeps native undo/redo, fires `input`
      if (document.execCommand?.('insertText', false, text) && el.value === before.slice(0, start) + text + before.slice(end)) return true
    } catch {
      /* fall through */
    }
    el.setRangeText(text, start, end, 'end')
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
    return el.value === before.slice(0, start) + text + before.slice(end)
  }

  return {
    el,
    kind: 'field',
    text: () => el.value,
    caret: () => (el.selectionStart != null && el.selectionStart === el.selectionEnd ? el.selectionStart : null),
    selection: () => (el.selectionStart != null && el.selectionEnd != null && el.selectionEnd > el.selectionStart ? { start: el.selectionStart, end: el.selectionEnd } : null),
    rect(start, end) {
      const s = list.find((x) => x.absStart === start && x.absEnd === end)
      const span = s && mirror?.querySelector<HTMLElement>(`[data-wa-id="${CSS.escape(s.id)}"]`)
      if (span) return span.getBoundingClientRect()
      return el.getBoundingClientRect()
    },
    replace: setValue,
    place(at) {
      el.focus({ preventScroll: true })
      el.setSelectionRange(at, at)
    },
    decorate(next) {
      list = next.slice().sort((a, b) => a.absStart - b.absStart)
      if (!list.length && !mirror) return
      ensureMirror()
      render()
      sync()
    },
    sync,
    destroy() {
      ro?.disconnect()
      el.removeEventListener('scroll', sync)
      mirror?.remove()
      mirror = null
    },
  }
}
