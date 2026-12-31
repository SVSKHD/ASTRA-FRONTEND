<script setup lang="ts">
/**
 * Liquid selection indicator — one continuous glass "drop" that moves between tabs.
 *
 * Drop it in as the first child of a tab/segment container (which must be position:relative).
 * It finds the active item by its existing ARIA state (aria-selected / aria-checked / data-active),
 * so containers keep their markup and layout; the items just stop painting their own background.
 *
 * Motion: x, y, width, height each follow a damped spring, so the drop glides and morphs to the
 * destination's size. It stretches along its direction of travel in proportion to speed and
 * squashes slightly as it decelerates. Retargeting mid-flight keeps position and velocity, so
 * rapid tapping never jumps. The rAF loop runs only while moving.
 *
 * Drag (optional): press on the active item and slide horizontally; the drop follows your
 * finger and, on release, the nearest item is selected by clicking it (the app's own handler).
 * Vertical movement is left to the page (scrolling is never blocked).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Spring } from '@/interaction/spring'
import { device, haptic } from '@/interaction/device'

const props = withDefaults(
  defineProps<{
    /** CSS selector for the active item, relative to the container */
    active?: string
    /** item selector (for dragging / nearest-item) */
    items?: string
    /** 'accent' = tinted drop (primary tab bar); 'glass' = light glass knob (segmented controls); 'solid' = filled accent pill (date strip) */
    variant?: 'accent' | 'glass' | 'solid'
    draggable?: boolean
  }>(),
  {
    active: ':scope > [aria-selected="true"], :scope > [aria-checked="true"], :scope > [data-active="true"]',
    items: ':scope > [role="tab"], :scope > [role="radio"], :scope > button',
    variant: 'glass',
    draggable: false,
  },
)

const el = ref<HTMLElement | null>(null)
const SP = { stiffness: 520, damping: 34, restDelta: 0.15, restSpeed: 3 }
const SIZE = { stiffness: 380, damping: 30, restDelta: 0.15, restSpeed: 3 }
const x = new Spring(0, SP)
const y = new Spring(0, SP)
const w = new Spring(0, SIZE)
const h = new Spring(0, SIZE)
const st = ref({ x: 0, y: 0, w: 0, h: 0, sx: 1, sy: 1, glow: 0, r: '9999px', shown: false })
let raf = 0
let last = 0
let lastV = 0
let dragging = false
let first = true
/** the item the drop last went to: a different one means a selection change (animate) */
let lastActive: HTMLElement | null = null

const reduce = () => device.reducedMotion()

function container() {
  return el.value?.parentElement ?? null
}
function activeItem(): HTMLElement | null {
  return (container()?.querySelector(props.active) as HTMLElement | null) ?? null
}
function rectOf(t: HTMLElement) {
  return { x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth, h: t.offsetHeight }
}

function render() {
  const vx = x.velocity
  const speed = Math.abs(vx)
  // stretch with speed; squash as it decelerates into place
  const decel = Math.max(0, (Math.abs(lastV) - speed) * 60) / 1
  const stretch = Math.min(0.22, speed / 4200)
  const squash = Math.min(0.06, decel / 90000)
  st.value = {
    ...st.value,
    x: x.value,
    y: y.value,
    w: w.value,
    h: h.value,
    sx: 1 + stretch - squash,
    sy: 1 - stretch * 0.45 + squash * 0.6,
    glow: Math.min(1, speed / 1600),
  }
  lastV = vx
}
function frame(t: number) {
  const dt = Math.min(1 / 30, last ? (t - last) / 1000 : 1 / 60)
  last = t
  const a = x.step(dt)
  const b = y.step(dt)
  const c = w.step(dt)
  const d = h.step(dt)
  render()
  if (a || b || c || d || dragging) raf = requestAnimationFrame(frame)
  else {
    raf = 0
    last = 0
    st.value = { ...st.value, sx: 1, sy: 1, glow: 0 }
  }
}
function kick() {
  if (!raf) {
    last = 0
    raf = requestAnimationFrame(frame)
  }
}

/** Move the drop to the active item (animated unless first paint or reduced motion). */
function retarget() {
  const t = activeItem()
  if (!t) {
    st.value = { ...st.value, shown: false }
    return
  }
  const r = rectOf(t)
  st.value = { ...st.value, r: getComputedStyle(t).borderRadius || '9999px', shown: true }
  const moved = lastActive !== null && lastActive !== t && lastActive.isConnected
  lastActive = t
  // a layout change snaps, but never when the selection itself just changed
  if ((first && !moved) || reduce()) {
    x.set(r.x)
    y.set(r.y)
    w.set(r.w)
    h.set(r.h)
    first = false
    render()
    return
  }
  if (dragging) return
  x.target = r.x
  y.target = r.y
  w.target = r.w
  h.target = r.h
  kick()
}

// ── drag ──
let pid = -1
let startX = 0
let startY = 0
let grab = 0
let armed = false
let suppressClick = false
function onDown(e: PointerEvent) {
  if (!props.draggable || e.button !== 0) return
  const t = activeItem()
  if (!t || !(e.target as Node) || !t.contains(e.target as Node)) return
  pid = e.pointerId
  startX = e.clientX
  startY = e.clientY
  grab = e.clientX - container()!.getBoundingClientRect().left - x.value
  armed = true
}
function onMove(e: PointerEvent) {
  if (e.pointerId !== pid || !armed) return
  const dx = e.clientX - startX
  const dy = e.clientY - startY
  if (!dragging) {
    if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) return void (armed = false) // a scroll
    if (Math.abs(dx) < 6) return
    dragging = true
    suppressClick = true
    kick()
  }
  const box = container()!.getBoundingClientRect()
  const items = [...container()!.querySelectorAll<HTMLElement>(props.items)]
  const min = items.length ? items[0].offsetLeft : 0
  const max = items.length ? items[items.length - 1].offsetLeft + items[items.length - 1].offsetWidth - w.value : box.width
  // the drop follows the finger (spring keeps it liquid), resisting past the ends
  let nx = e.clientX - box.left - grab
  if (nx < min) nx = min - Math.sqrt(min - nx) * 2
  if (nx > max) nx = max + Math.sqrt(nx - max) * 2
  x.target = nx
}
function onUp(e: PointerEvent) {
  if (e.pointerId !== pid) return
  pid = -1
  armed = false
  if (!dragging) return
  dragging = false
  const items = [...container()!.querySelectorAll<HTMLElement>(props.items)]
  const centre = x.value + w.value / 2
  let best: HTMLElement | null = null
  let bd = Infinity
  for (const it of items) {
    const d = Math.abs(it.offsetLeft + it.offsetWidth / 2 - centre)
    if (d < bd) {
      bd = d
      best = it
    }
  }
  if (best && best !== activeItem()) {
    haptic()
    best.click()
  }
  retarget()
  setTimeout(() => (suppressClick = false), 0)
}
function onClickCapture(e: MouseEvent) {
  if (suppressClick && e.isTrusted) {
    e.stopPropagation()
    e.preventDefault()
  }
}

let mo: MutationObserver | undefined
let ro: ResizeObserver | undefined
onMounted(() => {
  const c = container()
  if (!c) return
  retarget()
  // the active item changes by attribute; sizes change with fonts, themes and viewport
  mo = new MutationObserver(() => retarget())
  mo.observe(c, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'data-active'] })
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = c.offsetWidth
    let lastH = c.offsetHeight
    ro = new ResizeObserver(() => {
      // snap only when the layout really changed size; a selection change animates
      if (c.offsetWidth === lastW && c.offsetHeight === lastH) return
      lastW = c.offsetWidth
      lastH = c.offsetHeight
      first = true
      retarget()
    })
    ro.observe(c)
  }
  if (props.draggable) {
    c.dataset.liquidDrag = ''
    c.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    c.addEventListener('click', onClickCapture, true)
  }
  document.fonts?.ready.then(() => {
    first = true
    retarget()
  })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  mo?.disconnect()
  ro?.disconnect()
  const c = container()
  c?.removeEventListener('pointerdown', onDown)
  c?.removeEventListener('click', onClickCapture, true)
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
})

const style = computed(() => {
  const s = st.value
  return {
    width: s.w + 'px',
    height: s.h + 'px',
    borderRadius: s.r,
    opacity: s.shown ? 1 : 0,
    transform: `translate3d(${s.x}px, ${s.y}px, 0) scale(${s.sx.toFixed(4)}, ${s.sy.toFixed(4)})`,
    '--lv': s.glow.toFixed(3),
  }
})
defineExpose({ retarget })
</script>

<template>
  <span ref="el" aria-hidden="true" class="liquid" :class="variant" :style="style" />
</template>

<style scoped>
.liquid {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  z-index: 0;
  will-change: transform;
  transform-origin: center;
  transition: opacity 0.2s;
}
/* primary tab bar: tinted drop with an optical rim that brightens while moving */
.liquid.accent {
  background: var(--accent-soft);
  background-image: var(--spec);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, calc(0.18 + var(--lv) * 0.35)),
    inset 0 0 0 1px rgba(255, 255, 255, calc(0.06 + var(--lv) * 0.22)),
    0 2px 8px color-mix(in oklch, var(--accent) calc(14% + var(--lv) * 18%), transparent);
}
/* date strip: the filled accent pill, with the same optical rim */
.liquid.solid {
  background: var(--accent);
  background-image: var(--spec);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, calc(0.22 + var(--lv) * 0.3)),
    0 3px 10px color-mix(in oklch, var(--accent) calc(26% + var(--lv) * 18%), transparent);
}
/* segmented controls: the light glass knob */
.liquid.glass {
  background: var(--glass-strong);
  background-image: var(--spec);
  box-shadow:
    var(--sh-sm),
    inset 0 1px 0 rgba(255, 255, 255, calc(0.35 + var(--lv) * 0.4)),
    inset 0 0 0 1px rgba(255, 255, 255, calc(0.08 + var(--lv) * 0.25));
}
/* items sit above the drop */
:global(.has-liquid > :not(.liquid)) {
  position: relative;
  z-index: 1;
}
/* only a row whose drop is dragged takes sideways moves; any other row can be swiped along */
:global(.has-liquid[data-liquid-drag]) {
  touch-action: pan-y;
}
</style>
