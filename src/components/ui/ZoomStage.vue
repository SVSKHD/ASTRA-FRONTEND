<script setup lang="ts">
/**
 * A stage that can be zoomed and panned: buttons (+, −, fit), Ctrl/⌘ + wheel or a trackpad pinch
 * to zoom at the pointer, drag to pan once zoomed in, and the keyboard when focused (+ / − / 0,
 * arrows pan). Plain wheel and one-finger swipes keep scrolling the page, so the stage never
 * traps the page. Transform only (no layout change); the content keeps its own size.
 */
import { computed, ref } from 'vue'

const props = withDefaults(defineProps<{ label: string; min?: number; max?: number; height?: string }>(), { min: 1, max: 3, height: 'auto' })
const scale = ref(1)
const x = ref(0)
const y = ref(0)
const root = ref<HTMLElement | null>(null)
const style = computed(() => ({ transform: `translate(${x.value}px, ${y.value}px) scale(${scale.value})` }))
const pct = computed(() => Math.round(scale.value * 100))

function clampPan() {
  const el = root.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  const maxX = (w * (scale.value - 1)) / 1
  const maxY = (h * (scale.value - 1)) / 1
  x.value = Math.min(0, Math.max(-maxX, x.value))
  y.value = Math.min(0, Math.max(-maxY, y.value))
}
/** zoom to `s`, keeping the point (px, py) of the stage where it is */
function zoomTo(s: number, px?: number, py?: number) {
  const el = root.value
  const next = Math.min(props.max, Math.max(props.min, Math.round(s * 100) / 100))
  const cx = px ?? (el ? el.clientWidth / 2 : 0)
  const cy = py ?? (el ? el.clientHeight / 2 : 0)
  const k = next / scale.value
  x.value = cx - (cx - x.value) * k
  y.value = cy - (cy - y.value) * k
  scale.value = next
  clampPan()
}
const zoomIn = () => zoomTo(scale.value * 1.25)
const zoomOut = () => zoomTo(scale.value / 1.25)
const fit = () => ((scale.value = 1), (x.value = 0), (y.value = 0))
function onWheel(e: WheelEvent) {
  if (!e.ctrlKey && !e.metaKey) return // plain wheel scrolls the page
  e.preventDefault()
  const r = root.value!.getBoundingClientRect()
  zoomTo(scale.value * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top)
}
let drag: { id: number; x: number; y: number } | null = null
function down(e: PointerEvent) {
  if (scale.value <= 1 || (e.target as HTMLElement).closest('button, a, input, [data-hotspot]')) return
  drag = { id: e.pointerId, x: e.clientX - x.value, y: e.clientY - y.value }
  root.value?.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  x.value = e.clientX - drag.x
  y.value = e.clientY - drag.y
  clampPan()
}
const up = () => (drag = null)
function key(e: KeyboardEvent) {
  if (e.target !== root.value) return
  const k = e.key
  if (k === '+' || k === '=') zoomIn()
  else if (k === '-') zoomOut()
  else if (k === '0') fit()
  else if (scale.value > 1 && k.startsWith('Arrow')) {
    x.value += k === 'ArrowLeft' ? 40 : k === 'ArrowRight' ? -40 : 0
    y.value += k === 'ArrowUp' ? 40 : k === 'ArrowDown' ? -40 : 0
    clampPan()
  } else return
  e.preventDefault()
}
defineExpose({ zoomTo, fit, scale })
</script>

<template>
  <div class="zs" :style="{ height }">
    <div
      ref="root"
      class="vp"
      :class="{ pan: scale > 1 }"
      tabindex="0"
      role="group"
      :aria-label="`${label}. Zoom ${pct}%. Plus and minus zoom, 0 fits, arrows pan.`"
      data-sheet-nodrag
      @wheel="onWheel"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @keydown="key"
    >
      <div class="ct" :style="style"><slot /></div>
    </div>
    <div class="ctl">
      <button type="button" class="icon-btn" aria-label="Zoom out" :disabled="scale <= min" @click="zoomOut"><span class="ms text-[18px]">remove</span></button>
      <span class="w-[3.2em] text-center text-[.72em] tabular-nums text-text3" aria-hidden="true">{{ pct }}%</span>
      <button type="button" class="icon-btn" aria-label="Zoom in" :disabled="scale >= max" @click="zoomIn"><span class="ms text-[18px]">add</span></button>
      <button type="button" class="icon-btn" aria-label="Fit" :disabled="scale === 1" @click="fit"><span class="ms text-[18px]">fit_screen</span></button>
    </div>
  </div>
</template>

<style scoped>
.zs {
  position: relative;
  min-width: 0;
}
.vp {
  position: relative;
  height: 100%;
  overflow: hidden;
  border-radius: var(--r2);
  outline: none;
}
.vp:focus-visible {
  box-shadow: 0 0 0 2px var(--accent);
}
.vp.pan {
  cursor: grab;
  touch-action: none;
}
.ct {
  transform-origin: 0 0;
}
.ctl {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--glass-strong, var(--fill)) 90%, transparent);
  box-shadow: var(--sh-sm);
}
</style>
