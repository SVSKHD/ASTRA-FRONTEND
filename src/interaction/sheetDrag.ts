/**
 * Bottom-sheet drag (phones), driven by springs so it feels physical:
 * - the grip and the header follow the finger; so does the content when it is scrolled to the
 *   top and pulled down (like iOS);
 * - the scrim fades with the pull; past the close point the grip bends into a chevron and
 *   gives a haptic tick;
 * - on release the finger's speed carries into a spring: it closes (past ~30% or a flick),
 *   springs back with a soft settle, or expands / returns to its own height;
 * - pulling past full height stretches the sheet a little instead of leaving a gap;
 * - tapping the grip toggles expanded / natural height.
 * The grip and header use pointer events (`touch-action: none`). The content keeps native
 * scrolling: the sheet only takes a pull-down that starts while the content is at the top.
 */
import { ref, type Ref } from 'vue'
import { device, haptic } from './device'
import { Spring } from './spring'
import { useTheme } from '@/stores/theme'

const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable], [role=button], [role=switch], [role=tab], [role=slider], label'
/** content gestures the sheet must never take */
const NO_PULL = 'input[type=range], textarea:focus, [contenteditable]:focus, [data-sheet-nodrag], canvas'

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
  /** a release now would close the sheet (the grip shows a chevron) */
  const armed = ref(false)

  // gesture state
  let startY = 0
  let trail: { y: number; t: number }[] = []
  let startH = 0
  let natH = 0
  let maxH = 0
  let moved = false
  let grip = false
  let pid = -1
  // what is on screen
  let y = 0 // translateY
  let h = 0 // explicit height, 0 = natural
  let raf = 0
  let closing = false

  const motion = () => (theme.motion && !device.reducedMotion() ? theme.motion : 0)
  const canGrow = () => o.expandable() && (expanded.value || startH < maxH - 1)
  const fullHeight = (el: HTMLElement) => (el.parentElement ? Math.round(el.parentElement.clientHeight * 0.94) : el.getBoundingClientRect().height)
  const closeAt = (hh: number) => Math.min(hh * 0.3, 220)

  let savedMax: string | null = null
  function paint(el: HTMLElement) {
    el.style.transform = y ? `translate3d(0,${y.toFixed(2)}px,0)` : ''
    el.style.height = h ? `${h.toFixed(2)}px` : ''
    // the stretch past full height may pass the sheet's own max-height for a moment
    if (h > maxH + 0.5) {
      if (savedMax === null) savedMax = el.style.maxHeight
      el.style.maxHeight = `${h.toFixed(2)}px`
    } else if (savedMax !== null) {
      el.style.maxHeight = savedMax
      savedMax = null
    }
    // the scrim fades as the sheet goes down
    const scrim = el.parentElement
    if (scrim) {
      const hh = el.offsetHeight || 1
      const k = Math.max(0, Math.min(1, 1 - Math.max(0, y) / hh))
      scrim.style.background = y > 0 ? `color-mix(in srgb, var(--scrim) ${Math.round(k * 100)}%, transparent)` : ''
    }
  }

  function stop() {
    cancelAnimationFrame(raf)
    raf = 0
  }

  /**
   * Spring y and h to their targets, starting with velocity v (px/s).
   * `done` runs once both are at rest.
   */
  function animate(el: HTMLElement, to: { y: number; h: number }, v: number, opts: { stiffness: number; damping: number }, done?: () => void) {
    stop()
    const m = motion()
    if (!m) {
      y = to.y
      h = to.h
      paint(el)
      return done?.()
    }
    const k = opts.stiffness / (m * m)
    const c = opts.damping / m
    const hFrom = h || el.getBoundingClientRect().height
    const hTo = to.h || natural(el)
    const sy = new Spring(y, { stiffness: k, damping: c, restDelta: 0.5, restSpeed: 8 })
    sy.target = to.y
    sy.velocity = v
    const sh = new Spring(hFrom, { stiffness: k, damping: c, restDelta: 0.5, restSpeed: 8 })
    sh.target = hTo
    // the finger's upward speed also feeds an expanding height
    sh.velocity = to.h > hFrom ? Math.max(0, -v) : 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const a = sy.step(dt)
      const b = sh.step(dt)
      y = sy.value
      h = sh.value
      paint(el)
      if (a || b) raf = requestAnimationFrame(tick)
      else {
        raf = 0
        y = to.y
        h = to.h // 0 hands the height back to the content
        paint(el)
        done?.()
      }
    }
    raf = requestAnimationFrame(tick)
  }

  /** the sheet's own height, measured without a visible change */
  function natural(el: HTMLElement) {
    const keep = el.style.height
    el.style.height = ''
    const n = el.getBoundingClientRect().height
    el.style.height = keep
    return n
  }

  function setExpanded(on: boolean, v = 0) {
    const el = o.panel.value
    if (!el || !o.expandable()) return
    maxH = fullHeight(el)
    if (on) {
      natH = h || el.getBoundingClientRect().height
      h = natH
    } else if (!h) h = el.getBoundingClientRect().height
    expanded.value = on
    animate(el, { y: 0, h: on ? fullHeight(el) : 0 }, v, { stiffness: 380, damping: 34 })
  }

  /* ---------- gesture core ---------- */
  function begin(cy: number, t: number, fromGrip: boolean) {
    const el = o.panel.value
    if (!el || closing) return false
    stop()
    grip = fromGrip
    dragging.value = true
    moved = false
    armed.value = false
    trail = [{ y: cy, t }]
    // pick up from wherever a running animation left it
    startY = cy - Math.max(0, y)
    startH = h && !expanded.value ? natural(el) : h || el.getBoundingClientRect().height
    maxH = fullHeight(el)
    return true
  }

  function drag(cy: number, t: number) {
    const el = o.panel.value
    if (!el || !dragging.value) return
    const dy = cy - startY
    if (!moved) {
      if (Math.abs(dy - y) < 4) return
      moved = true
    }
    trail.push({ y: cy, t })
    if (trail.length > 12) trail.shift()
    if (dy < 0) {
      // up: grow toward full height, then stretch with resistance
      if (canGrow()) {
        const grow = Math.min(-dy, maxH - startH)
        h = startH + grow + rubber(-dy - grow, 60)
      } else h = startH + rubber(-dy, 60)
      y = 0
    } else {
      h = expanded.value ? startH : 0
      y = dy
    }
    const a = dy > closeAt(startH) && !(expanded.value && o.expandable())
    if (a !== armed.value) {
      armed.value = a
      if (a) haptic(6)
    }
    paint(el)
  }

  function end(cy: number, t: number, cancelled: boolean) {
    if (!dragging.value) return
    dragging.value = false
    const el = o.panel.value
    const wasArmed = armed.value
    armed.value = false
    if (!el) return
    if (!moved) {
      if (grip && canGrow()) {
        haptic()
        setExpanded(!expanded.value)
      }
      return
    }
    const dy = cy - startY
    // release speed over the last ~80 ms, px/s
    const t0 = trail.find((p) => t - p.t <= 80) ?? trail[trail.length - 1]
    const v = t0 ? ((cy - t0.y) / Math.max(16, t - t0.t)) * 1000 : 0
    const flickDown = v > 500 && dy > 24
    const flickUp = v < -500 && dy < -24
    const back = () => animate(el, { y: 0, h: expanded.value ? maxH : 0 }, v, { stiffness: 420, damping: 30 })
    if (cancelled) return back()

    if (dy > 0) {
      if (expanded.value && o.expandable() && !(dy > startH * 0.55 || (flickDown && dy > startH * 0.3))) {
        // first stop: its own height; a short drag springs back
        if (dy < Math.max(48, (startH - natH) * 0.35) && !flickDown) return back()
        haptic()
        // fold the drag distance into the height so the change is continuous
        h = Math.max(natH, startH - y)
        y = 0
        expanded.value = false
        return animate(el, { y: 0, h: 0 }, 0, { stiffness: 380, damping: 34 })
      }
      if (wasArmed || dy > closeAt(startH) || flickDown) {
        if (!wasArmed) haptic()
        return close(el, v)
      }
      return back()
    }
    if (canGrow() && !expanded.value && (-dy > (maxH - startH) * 0.35 || flickUp)) {
      haptic()
      expanded.value = true
      natH = startH
      return animate(el, { y: 0, h: maxH }, v, { stiffness: 380, damping: 34 })
    }
    back()
  }

  /** slide out with the finger's speed, then close */
  function close(el: HTMLElement, v: number) {
    closing = true
    el.style.pointerEvents = 'none'
    expanded.value = false
    const hh = el.getBoundingClientRect().height
    animate(el, { y: hh + 24, h }, Math.max(v, 900), { stiffness: 260, damping: 32 }, () => {
      closing = false
      o.onClose() // DialogHost fades what is left from here
    })
    // don't wait for the spring's last pixels
    setTimeout(() => {
      if (closing && y > hh * 0.85) {
        stop()
        closing = false
        o.onClose()
      }
    }, 260 * (motion() || 1))
  }

  /* ---------- pointer: grip and header ---------- */
  function pdown(e: PointerEvent, fromGrip: boolean) {
    if (!o.enabled() || e.button > 0 || dragging.value) return
    if (!fromGrip && (e.target as Element | null)?.closest?.(INTERACTIVE)) return
    if (!begin(e.clientY, e.timeStamp, fromGrip)) return
    pid = e.pointerId
    try {
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    } catch {
      /* capture is optional */
    }
  }
  const pmove = (e: PointerEvent) => e.pointerId === pid && drag(e.clientY, e.timeStamp)
  const pup = (e: PointerEvent) => {
    if (e.pointerId !== pid) return
    pid = -1
    end(e.clientY, e.timeStamp, e.type === 'pointercancel')
  }

  /* ---------- touch: pull down on content that is at the top ---------- */
  let tStart: { x: number; y: number; sc: HTMLElement | null } | null = null
  let tOwn = false
  function scroller(from: Element | null, root: HTMLElement): HTMLElement | null {
    for (let n = from as HTMLElement | null; n && n !== root; n = n.parentElement) {
      const s = getComputedStyle(n)
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n
    }
    return null
  }
  function tstart(e: TouchEvent) {
    tStart = null
    tOwn = false
    const el = o.panel.value
    if (!o.enabled() || !el || dragging.value || e.touches.length !== 1) return
    const target = e.target as Element
    if (target.closest('[data-sheet-head], .sheet-grip') || target.closest(NO_PULL)) return
    const sc = scroller(target, el)
    if (sc && sc.scrollTop > 0) return
    const t = e.touches[0]
    tStart = { x: t.clientX, y: t.clientY, sc }
  }
  function tmove(e: TouchEvent) {
    if (!tStart) return
    const t = e.touches[0]
    if (!tOwn) {
      const dx = t.clientX - tStart.x
      const dy = t.clientY - tStart.y
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      // only a clear downward pull while at the top; anything else stays native
      if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * 1.3 || (tStart.sc && tStart.sc.scrollTop > 0)) {
        tStart = null
        return
      }
      if (!begin(t.clientY, e.timeStamp, false)) return void (tStart = null)
      tOwn = true
    }
    if (e.cancelable) e.preventDefault()
    drag(t.clientY, e.timeStamp)
  }
  function tend(e: TouchEvent) {
    if (tOwn) {
      const t = e.changedTouches[0]
      end(t ? t.clientY : startY + y, e.timeStamp, e.type === 'touchcancel')
    }
    tStart = null
    tOwn = false
  }
  /** attach the content pull to the panel; returns a cleanup */
  function bindContent(el: HTMLElement) {
    el.addEventListener('touchstart', tstart, { passive: true })
    el.addEventListener('touchmove', tmove, { passive: false })
    el.addEventListener('touchend', tend)
    el.addEventListener('touchcancel', tend)
    return () => {
      el.removeEventListener('touchstart', tstart)
      el.removeEventListener('touchmove', tmove)
      el.removeEventListener('touchend', tend)
      el.removeEventListener('touchcancel', tend)
      stop()
    }
  }

  const handlers = (fromGrip: boolean) => ({
    pointerdown: (e: PointerEvent) => pdown(e, fromGrip),
    pointermove: pmove,
    pointerup: pup,
    pointercancel: pup,
  })

  return {
    expanded,
    dragging,
    armed,
    toggle: () => setExpanded(!expanded.value),
    bindContent,
    /** spread onto the grip */
    grip: handlers(true),
    /** spread onto the header (buttons and fields inside it keep working); mark it data-sheet-head */
    head: handlers(false),
  }
}

/** resistance past the end, like iOS */
export function rubber(x: number, d = 40) {
  return (x * d) / (x + d)
}
