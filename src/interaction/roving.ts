/**
 * Keyboard for every row of tabs (WAI-ARIA tabs / radio group pattern): `v-roving` on the
 * container that holds [role=tab] or [role=radio] buttons.
 *
 * - Tab moves focus into the row once, onto the selected item (the others get tabindex -1).
 * - ← → (and ↑ ↓) move to the previous / next item and select it, wrapping at the ends.
 * - Home / End go to the first / last item. Right-to-left layouts swap ← and →.
 * - Disabled items are skipped. Keys with Ctrl, Alt or ⌘ are left to the browser and the app.
 *
 * Selecting is the item's own click handler, so every row keeps its existing behaviour.
 * A row that scrolls sideways (phones) keeps its selected item in view, with a bit of the next.
 */
import type { Directive } from 'vue'
import { device } from './device'

const ITEM = '[role="tab"],[role="radio"]'
type Root = HTMLElement & { __roving?: { onKey: (e: KeyboardEvent) => void; mo?: MutationObserver } }

const isSelected = (el: Element) => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true'
const usable = (el: HTMLElement) => !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true'

/** this row's own items (not those of a nested row) */
export function rovingItems(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(ITEM)].filter((el) => el.closest('[data-roving]') === root && usable(el))
}

/** one tab stop per row: the selected item, else the first */
export function syncTabStops(root: HTMLElement) {
  const items = rovingItems(root)
  const stop = items.find(isSelected) ?? items[0]
  for (const it of items) it.tabIndex = it === stop ? 0 : -1
}

/** scroll the row (never the page) so the selected item is fully visible, with its neighbour peeking in */
export function revealSelected(root: HTMLElement, smooth = true) {
  const it = rovingItems(root).find(isSelected)
  if (!it) return
  let s: HTMLElement | null = root
  // the row itself scrolls, or the box right around it
  for (let i = 0; s && i < 2 && s.scrollWidth <= s.clientWidth + 1; i++) s = i === 0 ? s.parentElement : null
  if (!s || !/auto|scroll/.test(getComputedStyle(s).overflowX)) return
  const a = it.getBoundingClientRect()
  const b = s.getBoundingClientRect()
  const peek = Math.min(48, b.width / 5)
  const dx = a.left < b.left + peek ? a.left - b.left - peek : a.right > b.right - peek ? a.right - b.right + peek : 0
  if (dx) s.scrollBy?.({ left: dx, behavior: smooth && !device.reducedMotion() ? 'smooth' : 'auto' })
}

/** the item a key moves to, or null when the key isn't ours */
export function rovingTarget(items: HTMLElement[], current: HTMLElement, key: string, rtl = false): HTMLElement | null {
  const i = items.indexOf(current)
  if (i < 0 || !items.length) return null
  const next = (d: number) => items[(i + d + items.length) % items.length]
  switch (key) {
    case 'ArrowRight':
      return next(rtl ? -1 : 1)
    case 'ArrowLeft':
      return next(rtl ? 1 : -1)
    case 'ArrowDown':
      return next(1)
    case 'ArrowUp':
      return next(-1)
    case 'Home':
      return items[0]
    case 'End':
      return items[items.length - 1]
    default:
      return null
  }
}

export const vRoving: Directive<Root> = {
  mounted(el) {
    el.dataset.roving = ''
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
      const cur = (e.target as HTMLElement | null)?.closest<HTMLElement>(ITEM)
      if (!cur || cur.closest('[data-roving]') !== el) return
      const to = rovingTarget(rovingItems(el), cur, e.key, getComputedStyle(el).direction === 'rtl')
      if (!to) return
      e.preventDefault()
      to.focus()
      if (!isSelected(to)) to.click()
    }
    el.addEventListener('keydown', onKey)
    syncTabStops(el)
    revealSelected(el, false)
    let sel = rovingItems(el).find(isSelected)
    // the selection can change from outside (a click, a swipe, a store): keep the tab stop on it, and in view
    const onChange = () => {
      syncTabStops(el)
      const now = rovingItems(el).find(isSelected)
      if (now !== sel) revealSelected(el)
      sel = now
    }
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(onChange) : undefined
    mo?.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'disabled', 'aria-disabled'] })
    el.__roving = { onKey, mo }
  },
  updated(el) {
    syncTabStops(el)
  },
  unmounted(el) {
    if (!el.__roving) return
    el.removeEventListener('keydown', el.__roving.onKey)
    el.__roving.mo?.disconnect()
    delete el.__roving
  },
}
