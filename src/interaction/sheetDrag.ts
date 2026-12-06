/**
 * Bottom-sheet drag (phones). The grip and the sheet's header follow the finger:
 * - drag down to close (past ~30% of the sheet, or a quick flick), otherwise it springs back;
 * - drag up on a sheet shorter than full height to expand it; drag an expanded sheet down to
 *   return it to its own height, further to close;
 * - tapping the grip toggles expanded / natural height.
 * Only pointer events on the grip/header are used (they carry `touch-action: none`), so the
 * sheet body keeps native scrolling and the system keeps its own gestures.
 */
import { ref, type Ref } from 'vue'
import { device, haptic } from './device'
import { useTheme } from '@/stores/theme'

const EASE = 'cubic-bezier(.2,.9,.25,1)'
const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable], [role=button], [role=switch], [role=tab], label'

export interface SheetDragOptions {
  panel: Ref<HTMLElement | null>
  /** gesture is active (phones, sheet layout) */
  enabled: () => boolean
  /** the sheet can grow to full height (false when it is already tall) */
  expandable: () => boolean
  onClose: () => void
}

export function useSheetDrag(o: SheetDragOptions) {
  const theme = useTheme()
  const expanded = ref(false)
  const dragging = ref(false)
  let startY = 0
  /** recent finger positions, for the release speed */
  let trail: { y: number; t: number }[] = []
  let startH = 0
  /** the sheet's own height, remembered while it is expanded */
  let natH = 0
  let maxH = 0
  let moved = false
  let id = -1
  let grip = false

  /** expandable and not already as tall as it can get */
  const canGrow = () => o.expandable() && (expanded.value || startH < maxH - 1)
  const motion = () => (theme.motion && !device.reducedMotion() ? theme.motion : 0)

  function setTransition(el: HTMLElement, on: boolean) {
    const m = motion()
    el.style.transition = on && m ? `transform ${0.34 * m}s ${EASE}, height ${0.34 * m}s ${EASE}` : 'none'
  }
  function fullHeight(el: HTMLElement) {
    const parent = el.parentElement
    return parent ? Math.round(parent.clientHeight * 0.94) : startH
  }

  function setExpanded(on: boolean) {
    const el = o.panel.value
    if (!el || !o.expandable()) return
    const from = el.getBoundingClientRect().height
    let to: number
    if (on) to = fullHeight(el)
    else {
      // measure the natural height without a visible jump
      el.style.transition = 'none'
      el.style.height = ''
      to = el.getBoundingClientRect().height
      el.style.height = from + 'px'
      void el.offsetHeight
    }
    if (on) natH = from
    expanded.value = on
    setTransition(el, true)
    el.style.transform = ''
    el.style.height = to + 'px'
    if (!on) {
      const done = () => {
        if (!expanded.value) el.style.height = ''
        el.removeEventListener('transitionend', done)
      }
      if (motion()) el.addEventListener('transitionend', done)
      else done()
    }
  }

  function down(e: PointerEvent, fromGrip: boolean) {
    if (!o.enabled() || e.button > 0 || dragging.value) return
    if (!fromGrip && (e.target as Element | null)?.closest?.(INTERACTIVE)) return
    const el = o.panel.value
    if (!el) return
    grip = fromGrip
    id = e.pointerId
    dragging.value = true
    moved = false
    startY = e.clientY
    trail = [{ y: e.clientY, t: e.timeStamp }]
    startH = el.getBoundingClientRect().height
    maxH = fullHeight(el)
    try {
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    } catch {
      /* capture is optional */
    }
  }

  function move(e: PointerEvent) {
    if (!dragging.value || e.pointerId !== id) return
    const el = o.panel.value
    if (!el) return
    const dy = e.clientY - startY
    if (!moved) {
      if (Math.abs(dy) < 4) return
      moved = true
      setTransition(el, false)
    }
    trail.push({ y: e.clientY, t: e.timeStamp })
    if (trail.length > 12) trail.shift()
    if (dy < 0) {
      // up: grow toward full height, then resist
      if (o.expandable() && startH < maxH) {
        const grow = Math.min(-dy, maxH - startH)
        const extra = -dy - grow
        el.style.height = startH + grow + 'px'
        el.style.transform = extra ? `translateY(${-rubber(extra)}px)` : ''
      } else el.style.transform = `translateY(${-rubber(-dy)}px)`
    } else {
      if (expanded.value) el.style.height = startH + 'px'
      el.style.transform = `translateY(${dy}px)`
    }
  }

  function up(e: PointerEvent) {
    if (!dragging.value || e.pointerId !== id) return
    dragging.value = false
    const el = o.panel.value
    if (!el) return
    if (!moved) {
      // a tap on the grip toggles the size
      if (grip && canGrow()) {
        haptic()
        setExpanded(!expanded.value)
      }
      return
    }
    const dy = e.clientY - startY
    const h = startH
    // px/ms over the last ~80 ms
    const t0 = trail.find((p) => e.timeStamp - p.t <= 80) ?? trail[trail.length - 1]
    const vel = t0 ? (e.clientY - t0.y) / Math.max(16, e.timeStamp - t0.t) : 0
    const flickDown = vel > 0.5 && dy > 24
    const flickUp = vel < -0.5 && dy < -24
    if (e.type === 'pointercancel') return settle(el)
    if (dy > 0) {
      if (expanded.value && o.expandable() && !(dy > h * 0.55 || (flickDown && dy > h * 0.3))) {
        // first stop: back to its own height; a short drag springs back
        if (dy < Math.max(48, (h - natH) * 0.35) && !flickDown) return settle(el)
        haptic()
        el.style.transform = ''
        return setExpanded(false)
      }
      if (dy > Math.min(h * 0.3, 220) || flickDown) {
        haptic()
        expanded.value = false
        return o.onClose() // DialogHost slides it out from where the finger left it
      }
      return settle(el)
    }
    if (canGrow() && !expanded.value && (-dy > (maxH - startH) * 0.35 || flickUp)) {
      haptic()
      el.style.transform = ''
      return setExpanded(true)
    }
    settle(el)
  }

  /** spring back to where it started */
  function settle(el: HTMLElement) {
    setTransition(el, true)
    el.style.transform = ''
    if (expanded.value) return void (el.style.height = maxH + 'px')
    if (!el.style.height) return
    el.style.height = startH + 'px'
    const done = () => {
      if (!expanded.value && !dragging.value) el.style.height = ''
      el.removeEventListener('transitionend', done)
    }
    if (motion()) el.addEventListener('transitionend', done)
    else done()
  }

  return {
    expanded,
    dragging,
    toggle: () => setExpanded(!expanded.value),
    /** spread onto the grip */
    grip: {
      pointerdown: (e: PointerEvent) => down(e, true),
      pointermove: move,
      pointerup: up,
      pointercancel: up,
    },
    /** spread onto the header (buttons and fields inside it keep working) */
    head: {
      pointerdown: (e: PointerEvent) => down(e, false),
      pointermove: move,
      pointerup: up,
      pointercancel: up,
    },
  }
}

/** resistance past the end, like iOS */
export function rubber(x: number, d = 40) {
  return (x * d) / (x + d)
}
