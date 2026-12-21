/**
 * Long-press on touch (420 ms, cancelled by moving more than 8 px or lifting): the iOS way into
 * selection. Mouse uses ⌘/Ctrl/Shift-click instead, so a mouse never triggers it. The click that
 * ends a long-press is swallowed, so it doesn't also open the item.
 *
 *   const lp = longPress((id) => sel.enter(id))
 *   <div v-bind="lp.bind(n.id)" @click="lp.clicked() || open(n.id)">
 */
import { haptic } from './device'

export function longPress(onHold: (key: string) => void, ms = 420) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let sx = 0
  let sy = 0
  let swallow = false
  const cancel = () => clearTimeout(timer)
  return {
    bind: (key: string) => ({
      onPointerdown(e: PointerEvent) {
        swallow = false
        if (e.pointerType === 'mouse' || e.button !== 0) return
        sx = e.clientX
        sy = e.clientY
        cancel()
        timer = setTimeout(() => {
          swallow = true
          haptic(12)
          onHold(key)
        }, ms)
      },
      onPointermove(e: PointerEvent) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) cancel()
      },
      onPointerup: cancel,
      onPointercancel: cancel,
      onPointerleave: cancel,
      // iOS shows its own callout on a long press: not on these items
      onContextmenu(e: MouseEvent) {
        if ((e as PointerEvent).pointerType !== 'mouse' && swallow) e.preventDefault()
      },
    }),
    /** true (once) when this click ends a long-press: ignore it */
    clicked() {
      const s = swallow
      swallow = false
      return s
    },
  }
}
