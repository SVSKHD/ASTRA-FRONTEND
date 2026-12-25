<script setup lang="ts">
/**
 * Thinking orb: what an AI activity is doing right now, drawn by Thinking Orbs
 * (npm `thinking-orbs`, MIT © 2026 Jakub Antalik). Only the package's framework-free engine
 * (`thinking-orbs/engine`) is imported; its React component is not, so React never reaches the
 * bundle. This wrapper does what the original component does (canvas at the device pixel ratio,
 * pause off screen and in background tabs, one still frame with reduced motion) and adds what
 * Spasta needs: 13 activity states mapped onto the library's 9 motions, a tint per state from the
 * theme (accent, good, warn, bad), a short crossfade between states, any display size, and a
 * button (click opens the parent's activity panel).
 *
 * The state must come from real events (a request sent, audio recording, a tool call, a
 * sandbox run…); the orb never invents activity.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MODE_FRAMES, paintFrame, resolvePreset, type OrbState } from 'thinking-orbs/engine'
import { useTheme } from '@/stores/theme'

export type OrbActivity =
  | 'idle' | 'listening' | 'understanding' | 'processing' | 'searching' | 'explaining' | 'speaking'
  | 'executing' | 'evaluating' | 'waiting' | 'retrying' | 'completed' | 'error'

/** paused: hold the current frame (e.g. its screen is hidden with content-visibility, which IntersectionObserver can't see) */
const props = withDefaults(defineProps<{ state: OrbActivity; size?: number; label?: string; interactive?: boolean; paused?: boolean }>(), { size: 64, interactive: true, paused: false })
const emit = defineEmits<{ open: [] }>()

/** library motion, tint token, speed factor, still (no loop) */
const LOOK: Record<OrbActivity, { m: OrbState; tint: string | null; speed: number; still?: boolean; word: string }> = {
  idle: { m: 'breathing', tint: null, speed: 0.55, word: 'Ready' },
  listening: { m: 'listening', tint: '--accent', speed: 1, word: 'Listening' },
  understanding: { m: 'shaping', tint: '--accent', speed: 1, word: 'Understanding' },
  processing: { m: 'working', tint: '--accent', speed: 1, word: 'Processing' },
  searching: { m: 'searching', tint: '--accent', speed: 1, word: 'Searching' },
  explaining: { m: 'composing', tint: '--accent', speed: 1, word: 'Explaining' },
  speaking: { m: 'weaving', tint: '--accent', speed: 1.1, word: 'Speaking' },
  executing: { m: 'solving', tint: '--accent', speed: 1, word: 'Running code' },
  evaluating: { m: 'connecting', tint: '--accent', speed: 1, word: 'Checking results' },
  waiting: { m: 'breathing', tint: '--text3', speed: 0.4, word: 'Waiting' },
  retrying: { m: 'working', tint: '--warn', speed: 1.3, word: 'Retrying' },
  completed: { m: 'breathing', tint: '--ok', speed: 0.5, still: true, word: 'Done' },
  error: { m: 'breathing', tint: '--bad', speed: 0.5, still: true, word: 'Error' },
}
const word = computed(() => LOOK[props.state].word)

const theme = useTheme()
const canvas = ref<HTMLCanvasElement | null>(null)
const ENGINE = 64 // drawn in the library's 64px geometry, scaled to the display size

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

function draw(now: number) {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx || !cur) return
  const dpr = Math.min(2, devicePixelRatio || 1)
  const k = (props.size / ENGINE) * dpr
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, el.width, el.height)
  ctx.setTransform(k, 0, 0, k, 0, 0)
  const paintLayer = (l: Layer, alpha: number) => {
    const look = LOOK[l.state]
    const { mode, speed, opts } = resolvePreset(look.m, 64)
    const t = still() || look.still ? 0.6 : ((now - l.t0) / 1000) * speed * look.speed + 0.6
    ctx.globalAlpha = alpha
    paintFrame(ctx, MODE_FRAMES[mode](ENGINE, t, opts), theme.dark, l.tint)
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
  const dpr = Math.min(2, devicePixelRatio || 1)
  el.width = Math.round(props.size * dpr)
  el.height = Math.round(props.size * dpr)
}
function setState(s: OrbActivity) {
  const now = performance.now()
  if (cur && cur.state !== s) {
    prev = cur
    fadeAt = now
  }
  cur = { state: s, tint: rgbOf(LOOK[s].tint), t0: cur?.state === s ? cur.t0 : now }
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
watch(
  () => props.paused,
  (p) => (p ? stop() : start()),
)
watch(() => props.size, () => (resize(), draw(performance.now())))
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
