/**
 * Drag a trip stop between days by its handle: pointer capture on the handle only (so the row's
 * sideways swipe, the page's scroll and the sheet's pull-down keep their gestures), a floating
 * copy follows the pointer, rows marked `data-drop-day` accept it at the nearest gap, and a row
 * scrolls itself near its edges. Escape cancels. The drop is reported; the caller saves it.
 */
import { onBeforeUnmount, ref } from 'vue'

export interface DropTarget {
  day: string | null
  index: number
}
const UNSCHEDULED = '__none'

export function useStopDrag(onDrop: (id: string, t: DropTarget) => void) {
  const dragging = ref<string | null>(null)
  const over = ref<DropTarget | null>(null)
  let ghost: HTMLElement | null = null
  let dx = 0
  let dy = 0
  let pid = -1
  let handle: HTMLElement | null = null
  let autoscroll = 0

  function targetAt(x: number, y: number): DropTarget | null {
    if (ghost) ghost.style.visibility = 'hidden'
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    if (ghost) ghost.style.visibility = ''
    const row = el?.closest<HTMLElement>('[data-drop-day]')
    if (!row) return null
    const dayAttr = row.dataset.dropDay!
    const cards = [...row.querySelectorAll<HTMLElement>('[data-stop]')].filter((c) => c.dataset.stop !== dragging.value)
    let index = cards.length
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect()
      if (x < r.left + r.width / 2) {
        index = i
        break
      }
    }
    // keep the row in view while dragging near its edges
    const scroller = row.querySelector<HTMLElement>('[data-sheet-nodrag]')
    cancelAnimationFrame(autoscroll)
    if (scroller) {
      const r = scroller.getBoundingClientRect()
      const edge = x < r.left + 40 ? -1 : x > r.right - 40 ? 1 : 0
      if (edge) {
        const step = () => {
          scroller.scrollLeft += edge * 10
          autoscroll = requestAnimationFrame(step)
        }
        autoscroll = requestAnimationFrame(step)
      }
    }
    return { day: dayAttr === UNSCHEDULED ? null : dayAttr, index }
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== pid || !ghost) return
    ghost.style.transform = `translate(${e.clientX - dx}px, ${e.clientY - dy}px) rotate(2deg)`
    over.value = targetAt(e.clientX, e.clientY)
  }
  function end(e: PointerEvent | null, cancel = false) {
    if (e && e.pointerId !== pid) return
    const id = dragging.value
    const t = over.value
    cleanup()
    if (!cancel && id && t) onDrop(id, t)
  }
  const up = (e: PointerEvent) => end(e)
  const pcancel = (e: PointerEvent) => end(e, true)
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') end(null, true)
  }
  function cleanup() {
    cancelAnimationFrame(autoscroll)
    ghost?.remove()
    ghost = null
    try {
      if (handle && pid >= 0) handle.releasePointerCapture(pid)
    } catch {
      /* already released */
    }
    handle?.removeEventListener('pointermove', move)
    handle?.removeEventListener('pointerup', up)
    handle?.removeEventListener('pointercancel', pcancel)
    window.removeEventListener('keydown', key, true)
    handle = null
    pid = -1
    dragging.value = null
    over.value = null
    document.documentElement.classList.remove('stop-dragging')
  }

  /** start from the handle's pointerdown */
  function grab(id: string, e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]')
    if (!card) return
    e.preventDefault()
    handle = e.currentTarget as HTMLElement
    pid = e.pointerId
    handle.setPointerCapture(pid)
    const r = card.getBoundingClientRect()
    dx = e.clientX - r.left
    dy = e.clientY - r.top
    ghost = card.cloneNode(true) as HTMLElement
    Object.assign(ghost.style, {
      position: 'fixed', left: '0', top: '0', width: r.width + 'px', zIndex: '9999', pointerEvents: 'none',
      transform: `translate(${r.left}px, ${r.top}px)`, boxShadow: '0 18px 40px rgba(0,0,0,.35)', borderRadius: '14px', opacity: '0.95',
    })
    ghost.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ghost)
    dragging.value = id
    document.documentElement.classList.add('stop-dragging')
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', pcancel)
    window.addEventListener('keydown', key, true)
  }
  onBeforeUnmount(() => cleanup())
  return { dragging, over, grab, UNSCHEDULED }
}
