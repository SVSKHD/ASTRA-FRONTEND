/**
 * Shared touch feedback. One delegated pointer listener on the app root marks the pressed
 * control with [data-pressed]; CSS (src/styles/interaction.css) compresses it slightly and
 * brightens its glass edge, and springs it back on release.
 *
 * - Works for touch, pen and mouse (pointer events).
 * - Cancels when the finger moves away (> 10 px) or a scroll starts, so scrolling a list
 *   never leaves a row stuck "pressed".
 * - A completed touch press gives a light haptic tap (Android vibrate, iPhone system tick).
 * - Elements opt out with [data-no-press]; text inputs, sliders and the trading view never press.
 */
const PRESSABLE =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], a[href], label[for], .pressable'
const NEVER = 'input, textarea, select, [contenteditable="true"], [data-no-press], [role="slider"], canvas'
import { haptic } from './device'

const CANCEL_PX = 10

export function installPress(root: HTMLElement): () => void {
  let el: HTMLElement | null = null
  let x = 0
  let y = 0
  let pid = -1
  const release = () => {
    const e = el
    el = null
    pid = -1
    if (!e) return
    e.removeAttribute('data-pressed')
    // spring back (CSS animation), then clean up
    e.setAttribute('data-press-release', '')
    const done = () => {
      e.removeAttribute('data-press-release')
      e.style.removeProperty('--press-scale')
    }
    e.addEventListener('animationend', done, { once: true })
    setTimeout(done, 700)
  }
  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const t = e.target as HTMLElement | null
    if (!t || t.closest(NEVER)) return
    const target = t.closest<HTMLElement>(PRESSABLE)
    if (!target || !root.contains(target) || (target as HTMLButtonElement).disabled || target.getAttribute('aria-disabled') === 'true') return
    release()
    el = target
    pid = e.pointerId
    x = e.clientX
    y = e.clientY
    // big surfaces (rows, cards) compress less than small buttons
    const w = el.getBoundingClientRect().width
    if (w > 220) el.style.setProperty('--press-scale', '0.985')
    else if (w > 110) el.style.setProperty('--press-scale', '0.975')
    el.removeAttribute('data-press-release')
    el.setAttribute('data-pressed', '')
  }
  const move = (e: PointerEvent) => {
    if (!el || e.pointerId !== pid) return
    if (Math.abs(e.clientX - x) > CANCEL_PX || Math.abs(e.clientY - y) > CANCEL_PX) release()
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return
    // a completed touch press (not cancelled by moving or scrolling) gives a light tap
    if (el && e.pointerType !== 'mouse') haptic(6)
    release()
  }
  const opts = { passive: true, capture: true } as const
  root.addEventListener('pointerdown', down, opts)
  window.addEventListener('pointermove', move, opts)
  window.addEventListener('pointerup', up, opts)
  window.addEventListener('pointercancel', release, opts)
  // any scroll (lists, sheets) cancels the press
  window.addEventListener('scroll', release, opts)
  window.addEventListener('blur', release)
  return () => {
    release()
    root.removeEventListener('pointerdown', down, opts)
    window.removeEventListener('pointermove', move, opts)
    window.removeEventListener('pointerup', up, opts)
    window.removeEventListener('pointercancel', release, opts)
    window.removeEventListener('scroll', release, opts)
    window.removeEventListener('blur', release)
  }
}
