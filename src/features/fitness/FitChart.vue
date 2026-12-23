<script setup lang="ts">
/**
 * One-series SVG chart for Fitness (bars or a line), drawn at its own width (ResizeObserver).
 * One hue (the theme accent): rounded bar ends on the baseline, 2px line, 8px markers, a recessive
 * grid, a tooltip on hover / focus / tap, and a table for screen readers. Real values only: no
 * data draws nothing and says so.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export interface Point {
  label: string
  value: number
  /** full text for the tooltip and the table */
  tip: string
}
const props = withDefaults(defineProps<{ kind?: 'bars' | 'line'; points: Point[]; height?: number; title: string; empty?: string; zero?: boolean }>(), {
  kind: 'bars',
  height: 140,
  empty: 'Nothing recorded yet',
  zero: true,
})
const box = ref<HTMLElement | null>(null)
const w = ref(320)
let ro: ResizeObserver | undefined
onMounted(() => {
  if (!box.value) return
  w.value = box.value.clientWidth || 320
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => (w.value = box.value?.clientWidth || w.value))
    ro.observe(box.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())

const PAD = { l: 34, r: 8, t: 10, b: 22 }
const has = computed(() => props.points.some((p) => p.value > 0) || (props.kind === 'line' && props.points.length > 0))
const scale = computed(() => {
  const vals = props.points.map((p) => p.value)
  let lo = props.zero ? 0 : Math.min(...vals)
  let hi = Math.max(...vals, props.zero ? 1 : -Infinity)
  if (!props.zero) {
    const pad = Math.max((hi - lo) * 0.15, hi * 0.02, 0.5)
    lo -= pad
    hi += pad
  }
  const ih = props.height - PAD.t - PAD.b
  const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo || 1)) * ih
  // three recessive gridlines at round numbers
  const step = niceStep((hi - lo) / 3)
  const ticks: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100)
  return { y, ticks, lo }
})
function niceStep(x: number) {
  if (!(x > 0)) return 1
  const p = Math.pow(10, Math.floor(Math.log10(x)))
  const n = x / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}
const iw = computed(() => Math.max(10, w.value - PAD.l - PAD.r))
const xAt = (i: number) => PAD.l + (props.points.length <= 1 ? iw.value / 2 : (i / (props.points.length - 1)) * iw.value)
const band = computed(() => iw.value / Math.max(1, props.points.length))
const barW = computed(() => Math.max(4, Math.min(28, band.value - 2 - band.value * 0.35)))
const bars = computed(() =>
  props.points.map((p, i) => {
    const x = PAD.l + i * band.value + (band.value - barW.value) / 2
    const y0 = scale.value.y(scale.value.lo)
    const y1 = scale.value.y(p.value)
    const h = Math.max(0, y0 - y1)
    const r = Math.min(4, barW.value / 2, h)
    // rounded data end, square on the baseline
    const d = h <= 0 ? '' : `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + barW.value - r} Q${x + barW.value},${y1} ${x + barW.value},${y1 + r} V${y0} Z`
    return { d, x, cx: x + barW.value / 2, y: y1 }
  }),
)
const line = computed(() => props.points.map((p, i) => `${i ? 'L' : 'M'}${xAt(i)},${scale.value.y(p.value)}`).join(' '))
/** x labels: first, last, and a few between so they never collide */
const xLabels = computed(() => {
  const n = props.points.length
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw.value / 54))))
  return props.points.map((p, i) => ({ i, show: i === 0 || i === n - 1 || (i % every === 0 && n - 1 - i >= every / 2), label: p.label }))
})
const hover = ref<number | null>(null)
const tipX = computed(() => (hover.value == null ? 0 : props.kind === 'bars' ? bars.value[hover.value].cx : xAt(hover.value)))
const fmtTick = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v / 100) / 10 + 'k' : String(v))
function onMove(e: PointerEvent) {
  const r = (e.currentTarget as SVGElement).getBoundingClientRect()
  const x = e.clientX - r.left
  const n = props.points.length
  if (!n) return
  hover.value = props.kind === 'bars' ? Math.max(0, Math.min(n - 1, Math.floor((x - PAD.l) / band.value))) : Math.max(0, Math.min(n - 1, Math.round(((x - PAD.l) / iw.value) * (n - 1))))
}
function onKey(e: KeyboardEvent) {
  const n = props.points.length
  if (!n) return
  if (e.key === 'ArrowRight') hover.value = Math.min(n - 1, (hover.value ?? -1) + 1)
  else if (e.key === 'ArrowLeft') hover.value = Math.max(0, (hover.value ?? n) - 1)
  else return
  e.preventDefault()
}
</script>

<template>
  <div ref="box" class="relative w-full">
    <p v-if="!has" class="m-0 grid place-items-center rounded-r2 bg-fill text-[.84em] text-text3" :style="{ height: height + 'px' }">{{ empty }}</p>
    <template v-else>
      <svg
        :width="w"
        :height="height"
        role="img"
        :aria-label="title"
        tabindex="0"
        class="block touch-pan-y outline-none"
        @pointermove="onMove"
        @pointerdown="onMove"
        @pointerleave="hover = null"
        @keydown="onKey"
        @blur="hover = null"
      >
        <g class="grid">
          <line v-for="t in scale.ticks" :key="t" :x1="PAD.l" :x2="w - PAD.r" :y1="scale.y(t)" :y2="scale.y(t)" />
          <text v-for="t in scale.ticks" :key="'t' + t" :x="PAD.l - 6" :y="scale.y(t) + 3.5" text-anchor="end">{{ fmtTick(t) }}</text>
        </g>
        <g v-if="kind === 'bars'">
          <path v-for="(b, i) in bars" :key="i" :d="b.d" class="bar" :class="{ dim: hover != null && hover !== i }" />
        </g>
        <g v-else>
          <path :d="line" class="ln" />
          <circle v-for="(p, i) in points" :key="i" :cx="xAt(i)" :cy="scale.y(p.value)" :r="hover === i ? 5 : 4" class="dot" />
        </g>
        <line v-if="hover != null" :x1="tipX" :x2="tipX" :y1="PAD.t" :y2="height - PAD.b" class="cross" />
        <text v-for="l in xLabels.filter((x) => x.show)" :key="'x' + l.i" :x="kind === 'bars' ? bars[l.i].cx : xAt(l.i)" :y="height - 6" text-anchor="middle" class="xl">{{ l.label }}</text>
      </svg>
      <div
        v-if="hover != null"
        class="tip glass-strong pointer-events-none absolute top-0 rounded-[10px] px-2.5 py-1.5 text-[.78em]"
        :style="{ left: Math.min(Math.max(tipX - 70, 0), w - 140) + 'px' }"
        role="status"
      >
        {{ points[hover].tip }}
      </div>
      <table class="sr-only">
        <caption>{{ title }}</caption>
        <tbody>
          <tr v-for="(p, i) in points" :key="i"><td>{{ p.tip }}</td></tr>
        </tbody>
      </table>
    </template>
  </div>
</template>

<style scoped>
.grid line {
  stroke: var(--sep);
  stroke-width: 1;
}
.grid text,
.xl {
  fill: var(--text3);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.bar {
  fill: var(--accent);
  transition: opacity 0.15s;
}
.bar.dim {
  opacity: 0.45;
}
.ln {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.dot {
  fill: var(--accent);
  stroke: var(--glass-strong, var(--bg));
  stroke-width: 2;
}
.cross {
  stroke: var(--text3);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.tip {
  width: 140px;
  color: var(--text);
}
svg:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 8px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .bar {
    transition: none;
  }
}
</style>
