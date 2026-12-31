/**
 * Swipe between the tabs of a screen: `v-swipe-tabs="'Learning sections'"` on the content that a
 * row of tabs switches, with the row's aria-label. A sideways swipe selects the next or previous
 * tab by clicking it, so every row keeps its own behaviour (as v-roving does for the keyboard).
 *
 * Touch only. Vertical scrolling is never blocked; a move that starts out sideways is claimed, or
 * Chrome on touch screens takes it as "go back" and leaves the app. The swipe is left alone when it
 * - starts near a screen edge (the system's back swipe) or uses two fingers (pinch),
 * - is mostly vertical, short or slow,
 * - starts on something with its own sideways gesture: a field, a canvas, a row that scrolls
 *   sideways, or an element whose touch-action keeps horizontal moves (SwipeRow, ZoomStage…).
 *   Mark anything else that must keep its gesture `data-no-tab-swipe`.
 * It stops at the first and last tab (no wrapping).
 */
import type { Directive } from 'vue'
import { device, haptic } from './device'
import { rovingItems } from './roving'

const EDGE = 24
const MIN_X = 56
const MAX_MS = 700
const OWN_GESTURE = 'input, textarea, select, canvas, iframe, [contenteditable="true"], [role="slider"], [data-sheet-nodrag], [data-no-tab-swipe]'

const selected = (el: Element) => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true'

/** -1 previous, 1 next, 0 not a tab swipe */
export function swipeDirection(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (Math.abs(dx) < MIN_X || Math.abs(dx) < Math.abs(dy) * 1.8 || ms > MAX_MS) return 0
  return dx < 0 ? 1 : -1
}

/** does something between the touched element and the pane use sideways moves itself? */
export function ownsSideways(target: Element | null, root: Element): boolean {
  for (let el = target; el; el = el.parentElement) {
    if (el.matches(OWN_GESTURE)) return true
    const cs = getComputedStyle(el)
    if (cs.touchAction === 'none' || cs.touchAction === 'pan-y') return true
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 8) return true
    if (el === root) return false
  }
  return false
}

/** the visible row with this label: inside the pane (dialogs), else the screen's toolbar */
export function findRow(root: HTMLElement, label: string): HTMLElement | null {
  const rows = (from: ParentNode) => [...from.querySelectorAll<HTMLElement>('[data-roving]')].filter((r) => r.getAttribute('aria-label') === label && !r.closest('[inert]'))
  return rows(root)[0] ?? rows(document)[0] ?? null
}

/** select the tab beside the current one; false at the ends */
export function stepTab(row: HTMLElement, dir: 1 | -1): boolean {
  const items = rovingItems(row)
  const i = items.findIndex(selected)
  const next = i < 0 ? undefined : items[i + dir]
  if (!next) return false
  haptic()
  next.click()
  return true
}

type Root = HTMLElement & { __swipeTabs?: { label: string; off: () => void } }

export const vSwipeTabs: Directive<Root, string> = {
  mounted(el, b) {
    let start: { x: number; y: number; t: number } | null = null
    const down = (e: TouchEvent) => {
      start = null
      const t = e.touches[0]
      if (e.touches.length !== 1 || t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return
      if (ownsSideways(e.target as Element | null, el)) return
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp }
    }
    const move = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!start || !t || !e.cancelable) return
      const dx = Math.abs(t.clientX - start.x)
      if (dx > 4 && dx > Math.abs(t.clientY - start.y) * 1.8) e.preventDefault()
    }
    const up = (e: TouchEvent) => {
      const s = start
      start = null
      const t = e.changedTouches[0]
      if (!s || !t || e.touches.length) return
      const dir = swipeDirection(t.clientX - s.x, t.clientY - s.y, e.timeStamp - s.t)
      // selecting text by dragging is not a swipe
      if (!dir || !(window.getSelection()?.isCollapsed ?? true)) return
      const row = findRow(el, el.__swipeTabs!.label)
      const rtl = getComputedStyle(el).direction === 'rtl'
      if (!row || !stepTab(row, (rtl ? -dir : dir) as 1 | -1)) return
      // the new section follows the finger in; a dialog holds its own tabs, so it stays still
      if (!el.contains(row) && !device.reducedMotion())
        el.animate?.([{ opacity: 0.3, transform: `translateX(${dir * 32}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.25,1)' })
    }
    const cancel = () => (start = null)
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', up, { passive: true })
    el.addEventListener('touchcancel', cancel, { passive: true })
    el.__swipeTabs = {
      label: b.value,
      off: () => {
        el.removeEventListener('touchstart', down)
        el.removeEventListener('touchmove', move)
        el.removeEventListener('touchend', up)
        el.removeEventListener('touchcancel', cancel)
      },
    }
  },
  updated(el, b) {
    if (el.__swipeTabs) el.__swipeTabs.label = b.value
  },
  unmounted(el) {
    el.__swipeTabs?.off()
    delete el.__swipeTabs
  },
}
