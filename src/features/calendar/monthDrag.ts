/**
 * Drag tasks and events between days in the month view, with a mouse or a finger.
 * - Mouse: press a chip and move a few pixels.
 * - Touch: press and hold a chip (~0.3 s, it lifts with a haptic tick), then drag. A finger that
 *   moves before that is a normal scroll, so the page still scrolls.
 * A copy of the chip follows the pointer, the day under it lights up (cal.dragOver), and the drop
 * moves the item (with Undo). Escape cancels. The click that ends a drag never opens the item.
 */
import { onBeforeUnmount } from 'vue'
import { haptic } from '@/interaction/device'
import { useCalendar } from './store'
import { moveEvent, moveTask } from './items'

const HOLD_MS = 320
const SLOP = 8

export function useMonthDrag() {
  const cal = useCalendar()
  let pending: { x: number; y: number; id: number; touch: boolean; el: HTMLElement; k: string; item: string; from: string; timer?: ReturnType<typeof setTimeout> } | null = null
  let ghost: HTMLElement | null = null
  let dragging = false
  let off = { x: 0, y: 0 }

  function target(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    return el?.closest<HTMLElement>('[data-cal-day]')?.dataset.calDay ?? null
  }
  function lift() {
    if (!pending) return
    const p = pending
    dragging = true
    const r = p.el.getBoundingClientRect()
    off = { x: p.x - r.left, y: p.y - r.top }
    ghost = p.el.cloneNode(true) as HTMLElement
    Object.assign(ghost.style, {
      position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', margin: '0', zIndex: '2000', pointerEvents: 'none',
      transform: 'scale(1.06) rotate(-1.5deg)', boxShadow: '0 10px 28px rgba(0,0,0,.28), 0 2px 6px rgba(0,0,0,.18)', opacity: '0.96',
      transition: 'transform .16s cubic-bezier(.2,.9,.25,1.3)', backdropFilter: 'blur(8px)', borderRadius: '7px',
    })
    ghost.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ghost)
    p.el.style.opacity = '0.3'
    document.documentElement.classList.add('cal-dragging')
    cal.dragOver = p.from
    haptic(10)
  }
  function moveTo(x: number, y: number) {
    if (!ghost) return
    ghost.style.left = x - off.x + 'px'
    ghost.style.top = y - off.y + 'px'
    const t = target(x, y)
    if (t !== cal.dragOver) {
      cal.dragOver = t
      if (t) haptic(4)
    }
  }
  function finish(drop: boolean, x = 0, y = 0) {
    const p = pending
    clearTimeout(p?.timer)
    pending = null
    removeListeners()
    if (!p) return
    p.el.style.opacity = ''
    document.documentElement.classList.remove('cal-dragging')
    const t = drop && dragging ? target(x, y) : null
    const g = ghost
    ghost = null
    if (dragging) {
      // the click that ends a drag must not open the item
      const stop = (e: Event) => (e.stopPropagation(), e.preventDefault())
      window.addEventListener('click', stop, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 400)
    }
    dragging = false
    cal.dragOver = null
    if (g) {
      // settle into the target cell, or fly back home
      const dest = t ? document.querySelector<HTMLElement>(`[data-cal-day="${t}"]`) : p.el
      const r = dest?.getBoundingClientRect()
      if (r && g.animate) {
        const a = g.animate([{ opacity: 0.96 }, { left: r.left + 6 + 'px', top: r.top + 30 + 'px', opacity: 0, transform: 'scale(.9)' }], { duration: 180, easing: 'ease-out', fill: 'forwards' })
        a.onfinish = () => g.remove()
      } else g.remove()
    }
    if (t && t !== p.from) {
      haptic(10)
      if (p.k === 'task') moveTask(p.item, t)
      else if (p.k === 'event') moveEvent(p.item, t)
    }
  }

  const onMove = (e: PointerEvent) => {
    if (!pending || e.pointerId !== pending.id) return
    if (!dragging) {
      const far = Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > (pending.touch ? SLOP : 5)
      if (!far) return
      if (pending.touch) return finish(false) // moved before the hold: it's a scroll
      lift()
    }
    moveTo(e.clientX, e.clientY)
  }
  const onUp = (e: PointerEvent) => pending && e.pointerId === pending.id && finish(e.type === 'pointerup', e.clientX, e.clientY)
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dragging && (e.preventDefault(), finish(false))
  // while a finger drags, the page must not scroll (iOS needs a non-passive touchmove)
  const onTouchMove = (e: TouchEvent) => dragging && e.cancelable && e.preventDefault()
  const onContext = (e: Event) => pending && e.preventDefault()

  function addListeners() {
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('keydown', onKey)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('contextmenu', onContext)
  }
  function removeListeners() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('contextmenu', onContext)
  }

  /** pointerdown on the month grid: starts tracking when it lands on a movable chip */
  function down(e: PointerEvent) {
    if (pending || e.button > 0) return
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-cal-item]')
    if (!el) return
    const [k, item, from] = (el.dataset.calItem || '').split('|')
    if (k !== 'task' && k !== 'event') return
    const touch = e.pointerType !== 'mouse'
    pending = { x: e.clientX, y: e.clientY, id: e.pointerId, touch, el, k, item, from }
    if (touch) pending.timer = setTimeout(lift, HOLD_MS)
    addListeners()
  }

  onBeforeUnmount(() => finish(false))
  return { down }
}
