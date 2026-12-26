<script setup lang="ts">
/**
 * Thinking orb: what an AI activity is doing right now, drawn by Thinking Orbs
 * (npm `thinking-orbs`, MIT © 2026 Jakub Antalik). Only the package's framework-free engine
 * (`thinking-orbs/engine`) is imported; its React component is not, so React never reaches the
 * bundle. This wrapper does what the original component does (canvas at the device pixel ratio,
 * pause off screen and in background tabs, one still frame with reduced motion) and adds what
 * Spasta needs: 16 activity states mapped onto the library's 9 motions, a short crossfade between
 * states, any display size, and a button (click opens the parent's activity panel).
 *
 * Contrast: the library's own ink (grey dots, near = bright on dark) is drawn on its own plate
 * (dark or light with the theme), never straight on tinted glass where far dots disappear. Only
 * outcome states are tinted (retrying, done, error), plus an optional provider colour. The
 * library's hand-tuned 20 / 32 / 64 px designs are picked by display size, so a small orb keeps
 * readable dots and a large one its full detail.
 *
 * The state must come from real events (a request sent, audio recording, a tool call, a
 * sandbox run…); the orb never invents activity.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MODE_FRAMES, paintFrame, resolvePreset, type OrbState } from 'thinking-orbs/engine'
import { useTheme } from '@/stores/theme'

export type OrbActivity =
  | 'idle' | 'listening' | 'understanding' | 'thinking' | 'processing' | 'searching' | 'generating' | 'explaining' | 'speaking'
  | 'executing' | 'evaluating' | 'validating' | 'waiting' | 'retrying' | 'completed' | 'error'

/** paused: hold the current frame (e.g. its screen is hidden with content-visibility, which IntersectionObserver can't see) */
/** provider: tints the working motion in the provider's colour (only for providers listed below) */
const props = withDefaults(
  defineProps<{ state: OrbActivity; size?: number; label?: string; interactive?: boolean; paused?: boolean; plate?: boolean; provider?: string | null }>(),
  { size: 64, interactive: true, paused: false, plate: true, provider: null },
)
const emit = defineEmits<{ open: [] }>()

/** library motion, tint token, speed factor, still (no loop) */
const LOOK: Record<OrbActivity, { m: OrbState; tint: string | null; speed: number; still?: boolean; work?: boolean; word: string }> = {
  idle: { m: 'breathing', tint: null, speed: 0.55, word: 'Ready' },
  listening: { m: 'listening', tint: null, speed: 1, work: true, word: 'Listening' },
  understanding: { m: 'shaping', tint: null, speed: 1, work: true, word: 'Understanding' },
  thinking: { m: 'working', tint: null, speed: 1, work: true, word: 'Thinking' },
  processing: { m: 'working', tint: null, speed: 1, work: true, word: 'Processing' },
  searching: { m: 'searching', tint: null, speed: 1, work: true, word: 'Searching' },
  generating: { m: 'composing', tint: null, speed: 1, work: true, word: 'Generating' },
  explaining: { m: 'composing', tint: null, speed: 1, work: true, word: 'Explaining' },
  speaking: { m: 'weaving', tint: null, speed: 1.1, work: true, word: 'Speaking' },
  executing: { m: 'solving', tint: null, speed: 1, work: true, word: 'Running code' },
  evaluating: { m: 'connecting', tint: null, speed: 1, work: true, word: 'Checking results' },
  validating: { m: 'connecting', tint: null, speed: 1, work: true, word: 'Validating' },
  waiting: { m: 'breathing', tint: null, speed: 0.4, word: 'Waiting' },
  retrying: { m: 'working', tint: '--warn', speed: 1.3, word: 'Retrying' },
  completed: { m: 'breathing', tint: '--ok', speed: 0.5, still: true, word: 'Done' },
  error: { m: 'breathing', tint: '--bad', speed: 0.5, still: true, word: 'Error' },
}
/** provider colours for the working motions (a provider not listed keeps the library's grey ink) */
const PROVIDER: Record<string, { r: number; g: number; b: number }> = {
  anthropic: { r: 217, g: 119, b: 87 },
  google: { r: 79, g: 142, b: 247 },
}
const word = computed(() => LOOK[props.state].word)

const theme = useTheme()
const canvas = ref<HTMLCanvasElement | null>(null)
/** the library's hand-tuned design closest to the display size (20, 32 or 64 px), scaled to fit */
const design = () => (props.size < 28 ? 20 : props.size < 48 ? 32 : 64)

/** a theme colour (any CSS syntax, oklch included) as rgb, via a 1×1 canvas */
function rgbOf(token: string | null): { r: number; g: number; b: number } | undefined {
  if (!token || !canvas.value) return undefined
  const css = getComputedStyle(canvas.value).getPropertyValue(token).trim()
  if (!css) return undefined
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!c) return undefined
  c.fillStyle = '#000'
  c.fillStyle = css
  c.fillRect(0, 0, 1, 1)
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data
  return { r, g, b }
}

type Layer = { state: OrbActivity; tint: ReturnType<typeof rgbOf>; t0: number }
let cur: Layer | null = null
let prev: Layer | null = null
let fadeAt = 0
const FADE = 280
let raf = 0
let running = false
let visible = true
let io: IntersectionObserver | null = null
const still = () => theme.still

/** the plate is dark on dark themes and light on light ones, so the library's ink keeps its contrast */
const plateDark = () => theme.dark

/** on a dark plate the library darkens far dots towards black: start a tint brighter so it keeps
 * the grey original's contrast */
const lift = (c: { r: number; g: number; b: number }) => ({ r: c.r + (255 - c.r) * 0.4, g: c.g + (255 - c.g) * 0.4, b: c.b + (255 - c.b) * 0.4 })

function plate(ctx: CanvasRenderingContext2D, d: number) {
  const r = d / 2
  const g = ctx.createRadialGradient(r, r * 0.8, r * 0.1, r, r, r)
  if (plateDark()) {
    g.addColorStop(0, 'rgba(30,30,40,0.96)')
    g.addColorStop(1, 'rgba(10,10,16,0.96)')
  } else {
    g.addColorStop(0, 'rgba(255,255,255,0.98)')
    g.addColorStop(1, 'rgba(236,236,242,0.98)')
  }
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(r, r, r - 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = plateDark() ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)'
  ctx.stroke()
}

function draw(now: number) {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx || !cur) return
  const dpr = Math.min(3, devicePixelRatio || 1)
  const D = design()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, el.width, el.height)
  if (props.plate) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    plate(ctx, props.size)
  }
  // the motion sits inside the plate with a margin, at the chosen design's geometry
  const inner = props.plate ? props.size * 0.8 : props.size
  const off = ((props.size - inner) / 2) * dpr
  const k = (inner / D) * dpr
  ctx.setTransform(k, 0, 0, k, off, off)
  const dark = props.plate ? plateDark() : theme.dark
  const paintLayer = (l: Layer, alpha: number) => {
    const look = LOOK[l.state]
    const { mode, speed, opts } = resolvePreset(look.m, D as 64 | 32 | 20)
    const t = still() || look.still ? 0.6 : ((now - l.t0) / 1000) * speed * look.speed + 0.6
    ctx.globalAlpha = alpha
    paintFrame(ctx, MODE_FRAMES[mode](D, t, opts), dark, l.tint && (dark ? lift(l.tint) : l.tint))
  }
  const p = prev && !still() ? Math.min(1, (now - fadeAt) / FADE) : 1
  if (p < 1 && prev) paintLayer(prev, 1 - p)
  else prev = null
  paintLayer(cur, p)
  ctx.globalAlpha = 1
}
const loops = () => !!cur && !still() && (!LOOK[cur.state].still || !!prev)
function loop(now: number) {
  draw(now)
  if (running && loops()) raf = requestAnimationFrame(loop)
  else running = false
}
function start() {
  if (running || !visible || props.paused || document.visibilityState === 'hidden') return
  if (!loops()) return draw(performance.now())
  running = true
  raf = requestAnimationFrame(loop)
}
function stop() {
  running = false
  cancelAnimationFrame(raf)
}
function resize() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(3, devicePixelRatio || 1)
  el.width = Math.round(props.size * dpr)
  el.height = Math.round(props.size * dpr)
}
function setState(s: OrbActivity) {
  const now = performance.now()
  if (cur && cur.state !== s) {
    prev = cur
    fadeAt = now
  }
  const look = LOOK[s]
  const brand = look.work && props.provider ? PROVIDER[props.provider.toLowerCase()] : undefined
  cur = { state: s, tint: rgbOf(look.tint) ?? brand, t0: cur?.state === s ? cur.t0 : now }
  stop()
  start()
}
const onVis = () => (document.visibilityState === 'hidden' ? stop() : start())

onMounted(() => {
  resize()
  setState(props.state)
  if (typeof IntersectionObserver !== 'undefined' && canvas.value) {
    io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible) start()
      else stop()
    })
    io.observe(canvas.value)
  }
  document.addEventListener('visibilitychange', onVis)
})
watch(() => props.state, setState)
watch(() => props.provider, () => cur && setState(cur.state))
watch(
  () => props.paused,
  (p) => (p ? stop() : start()),
)
watch(
  () => [props.size, props.plate],
  () => (resize(), draw(performance.now())),
)
// theme change: new tints and substrate
watch(() => [theme.dark, theme.effective.p.bg, theme.still], () => cur && setState(cur.state))
onBeforeUnmount(() => {
  stop()
  io?.disconnect()
  document.removeEventListener('visibilitychange', onVis)
})
defineExpose({ word })
</script>

<template>
  <button
    v-if="interactive"
    type="button"
    class="orb"
    :style="{ width: size + 'px', height: size + 'px' }"
    :aria-label="`${label || 'AI'}: ${word}. Show activity`"
    :data-state="state"
    @click="emit('open')"
  >
    <canvas ref="canvas" :style="{ width: size + 'px', height: size + 'px' }" aria-hidden="true" />
  </button>
  <span v-else class="orb" role="img" :aria-label="`${label || 'AI'}: ${word}`" :data-state="state" :style="{ width: size + 'px', height: size + 'px' }">
    <canvas ref="canvas" :style="{ width: size + 'px', height: size + 'px' }" aria-hidden="true" />
  </span>
</template>

<style scoped>
.orb {
  display: inline-grid;
  flex: none;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
}
span.orb {
  cursor: default;
}
.orb canvas {
  display: block;
}
.orb:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
