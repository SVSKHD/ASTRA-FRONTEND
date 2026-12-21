/**
 * `v-writing="{ id: 'task:' + t.id + ':title' }"` opts one editor into the writing assistant.
 * Registration is explicit: nothing is attached globally. The directive refuses fields that must
 * never be sent anywhere (passwords, emails, URLs, numbers, dates, search boxes, anything marked
 * data-no-writing), even if someone adds it to one by mistake.
 */
import type { Directive } from 'vue'
import { useWriting, type EditorOptions } from './engine'

const REFUSED_TYPES = new Set(['password', 'email', 'url', 'number', 'date', 'time', 'datetime-local', 'month', 'week', 'search', 'tel', 'hidden', 'range', 'color', 'file'])

export function eligible(el: HTMLElement): boolean {
  if (el.closest('[data-no-writing]')) return false
  if (el instanceof HTMLInputElement) {
    if (REFUSED_TYPES.has(el.type)) return false
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase()
    if (/password|one-time-code|cc-|email|username/.test(ac)) return false
    return true
  }
  if (el instanceof HTMLTextAreaElement) return true
  return el.isContentEditable || el.getAttribute('contenteditable') === 'true'
}

type El = HTMLElement & { __wa?: { id: string; off: () => void } }

function attach(el: El, v: EditorOptions | null | undefined) {
  if (!v?.id || !eligible(el)) return
  el.__wa = { id: v.id, off: useWriting().register(el, v) }
}

export const vWriting: Directive<El, EditorOptions | null | undefined> = {
  mounted: (el, b) => attach(el, b.value),
  updated(el, b) {
    if (el.__wa?.id === b.value?.id) return
    el.__wa?.off()
    el.__wa = undefined
    attach(el, b.value)
  },
  beforeUnmount(el) {
    el.__wa?.off()
    el.__wa = undefined
  },
}
