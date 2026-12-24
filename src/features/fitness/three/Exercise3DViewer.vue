<script setup lang="ts">
/**
 * 360° interactive 3D view of one exercise: Astra's own rigged figure performing the
 * movement, with the exercise's catalogue muscles highlighted.
 *
 * - three.js loads only when a viewer mounts (engine.ts is its own chunk).
 * - Drag to orbit, pinch or wheel to zoom; arrow keys rotate, + / − zoom, Space plays, 0 resets.
 *   The canvas keeps its gestures from the sheet (data-sheet-nodrag, touch-action: none).
 * - Rendering stops while the viewer is off screen or the tab is hidden; everything is freed on
 *   unmount.
 * - Without WebGL (or if the GPU context is lost) it shows the movement's still image, rendered
 *   from the same figure, plus the muscle legend.
 * - The legend names the movement the figure performs (a family clip can serve several similar
 *   exercises); the highlighted muscles are always this exercise's own, from the catalogue.
 */
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { useSettings } from '@/stores/settings'
import { useTheme } from '@/stores/theme'
import { useUi } from '@/stores/ui'
import { cssHex, VIEWER_3D, type Viewer3D } from './context'
import { loadManifest, loadMovement, stillUrl, type ManifestClip, type Movement } from './registry'
import type { ExerciseScene, View } from './engine'
import ExerciseModel from './ExerciseModel.vue'
import EquipmentRenderer from './EquipmentRenderer.vue'
import MuscleHighlighter from './MuscleHighlighter.vue'
import ExercisePlaybackControls from './ExercisePlaybackControls.vue'

const props = withDefaults(defineProps<{ exRef: string; primary: string[]; secondary: string[]; name?: string; compact?: boolean; height?: number }>(), {
  name: 'Exercise',
  compact: false,
  height: 300,
})
const emit = defineEmits<{ unavailable: [reason: string]; ready: [meta: ManifestClip] }>()
const s = useSettings()
const theme = useTheme()
const ui = useUi()

const movement = shallowRef<Movement | null>(null)
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const state = ref<'loading' | 'ready' | 'still' | 'error'>('loading')
const errorText = ref('')
const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const canFullscreen = typeof document !== 'undefined' && !!(document.fullscreenEnabled || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled)

const engine = shallowRef<ExerciseScene | null>(null)
const meta = shallowRef<ManifestClip | null>(null)
const playing = ref(!reducedMotion)
const speed = ref(1)
const autoRotate = ref(!reducedMotion && s.s.fitness3dAutoRotate)
const highlight = ref(true)
const selected = ref<string | null>(null)
const fullscreen = ref(false)

const ctx: Viewer3D = {
  engine, meta, playing, speed, autoRotate, highlight, selected, fullscreen, canFullscreen, reducedMotion,
  compact: props.compact,
  name: props.name,
  view: (v: View) => engine.value?.view(v),
  toggleFullscreen,
  fail: (e: unknown) => {
    if (state.value === 'still') return
    errorText.value = e instanceof Error ? e.message : String(e)
    state.value = 'error'
    emit('unavailable', 'error')
  },
}
provide(VIEWER_3D, ctx)

watch(autoRotate, (on) => {
  engine.value?.setAutoRotate(on)
  if (s.s.fitness3dAutoRotate !== on) s.set('fitness3dAutoRotate', on)
})

function palette() {
  const el = root.value
  if (!el || !engine.value) return
  const dark = theme.dark
  // primary: the theme accent; secondary: halfway between the accent and the body colour, so
  // it reads as "also worked" in every theme; everything else: a quiet neutral
  const neutral = dark ? '#555a66' : '#c4c8d0'
  engine.value.setPalette({
    primary: cssHex(el, 'var(--accent)'),
    secondary: cssHex(el, `color-mix(in oklch, var(--accent) 50%, ${neutral})`),
    neutral,
    dark,
  })
}
watch(() => [theme.tokens, theme.dark], () => requestAnimationFrame(palette), { deep: true })

function onLoaded(m: ManifestClip) {
  state.value = 'ready'
  palette()
  engine.value?.setInset(58) // the floating control bar (48 px + margin)
  emit('ready', m)
}

let unmounted = false
/** still frames instead of WebGL: name the movement from the manifest (no engine needed) */
function showStill() {
  state.value = 'still'
  emit('unavailable', 'webgl')
  const clip = movement.value?.clip
  if (clip) loadManifest().then((m) => !unmounted && (meta.value = m.clips[clip] ?? null), () => {})
}

// ------------------------------------------------------------------ lifecycle
let io: IntersectionObserver | null = null
let ro: ResizeObserver | null = null
let onScreen = true
const syncVisible = () => engine.value?.setVisible(onScreen && document.visibilityState === 'visible')

onMounted(async () => {
  let mod: typeof import('./engine')
  try {
    // the mapping and the engine load in parallel, only now
    const [mv, m] = await Promise.all([loadMovement(props.exRef), import('./engine')])
    movement.value = mv
    mod = m
  } catch (e) {
    return ctx.fail(e)
  }
  if (unmounted) return
  if (!movement.value) {
    state.value = 'error'
    errorText.value = 'No 3D movement for this exercise.'
    return emit('unavailable', 'none')
  }
  if (!mod.webglAvailable()) return showStill()
  if (!canvas.value || !root.value) return
  try {
    engine.value = new mod.ExerciseScene(canvas.value, { reducedMotion })
  } catch {
    return showStill()
  }
  const e = engine.value
  e.onFrame = () => {
    if (canvas.value) canvas.value.dataset.frames = String(e.frames)
  }
  e.setAutoRotate(autoRotate.value)
  canvas.value.dataset.quality = e.quality
  canvas.value.addEventListener('webglcontextlost', onContextLost)
  ro = new ResizeObserver(([entry]) => e.resize(entry.contentRect.width, entry.contentRect.height))
  ro.observe(canvas.value)
  io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting
    syncVisible()
  }, { threshold: 0.02 })
  io.observe(root.value)
  document.addEventListener('visibilitychange', syncVisible)
  document.addEventListener('fullscreenchange', onFsChange)
})

function onContextLost(ev: Event) {
  ev.preventDefault()
  teardown()
  showStill()
}

function teardown() {
  io?.disconnect()
  ro?.disconnect()
  io = ro = null
  document.removeEventListener('visibilitychange', syncVisible)
  document.removeEventListener('fullscreenchange', onFsChange)
  canvas.value?.removeEventListener('webglcontextlost', onContextLost)
  engine.value?.dispose()
  engine.value = null
}
onBeforeUnmount(() => {
  unmounted = true
  if (document.fullscreenElement && document.fullscreenElement === root.value) void document.exitFullscreen()
  teardown()
})

// ------------------------------------------------------------------ input
let down: { x: number; y: number; t: number } | null = null
function onPointerDown(e: PointerEvent) {
  down = { x: e.clientX, y: e.clientY, t: e.timeStamp }
}
function onPointerUp(e: PointerEvent) {
  if (!down || !engine.value) return
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
  const tap = moved < 6 && e.timeStamp - down.t < 500
  down = null
  if (!tap || !highlight.value) return
  const m = engine.value.pick(e.clientX, e.clientY)
  selected.value = m && m !== selected.value ? m : null
}
function onKey(e: KeyboardEvent) {
  const en = engine.value
  if (!en) return
  const k = e.key
  if (k === 'ArrowLeft' || k === 'ArrowRight') en.rotateBy(k === 'ArrowLeft' ? -15 : 15, 0)
  else if (k === 'ArrowUp' || k === 'ArrowDown') en.rotateBy(0, k === 'ArrowUp' ? 10 : -10)
  else if (k === '+' || k === '=') en.zoomBy(0.85)
  else if (k === '-' || k === '_') en.zoomBy(1.18)
  else if (k === ' ') playing.value = !playing.value
  else if (k === '0') en.view('default')
  else return
  e.preventDefault()
}

// ------------------------------------------------------------------ fullscreen
function onFsChange() {
  fullscreen.value = document.fullscreenElement === root.value
}
function toggleFullscreen() {
  const el = root.value as (HTMLElement & { webkitRequestFullscreen?: () => void }) | null
  if (!el) return
  if (document.fullscreenElement) return void document.exitFullscreen()
  if (el.requestFullscreen) el.requestFullscreen().catch(() => ui.toast('Full screen isn’t available here', 'info'))
  else el.webkitRequestFullscreen?.()
}

const label = computed(() => `${props.name}: 3D model of the movement. Drag to rotate, pinch or scroll to zoom. Arrow keys rotate, plus and minus zoom, Space plays or pauses, 0 resets the view.`)
</script>

<template>
  <div ref="root" class="v3d" :class="{ fs: fullscreen, compact }" data-sheet-nodrag :data-state="state">
    <div class="stage" :style="{ height: fullscreen ? '100%' : height + 'px' }">
      <template v-if="state === 'still' && movement">
        <img class="still" :src="stillUrl(movement.clip)" :alt="`${name}: start and hardest point of the movement`" loading="lazy" decoding="async" />
        <span class="note">3D needs WebGL, which isn’t available here: showing still frames.</span>
      </template>
      <template v-else>
        <canvas
          ref="canvas"
          class="cv"
          tabindex="0"
          role="img"
          :aria-label="label"
          @pointerdown="onPointerDown"
          @pointerup="onPointerUp"
          @keydown="onKey"
        />
        <div v-if="state === 'loading'" class="over" aria-live="polite"><span class="spin" aria-hidden="true" />Loading 3D…</div>
        <div v-else-if="state === 'error'" class="over" role="status"><span class="ms text-[22px]">error</span>{{ errorText || 'The 3D view couldn’t load.' }}</div>
        <template v-if="engine">
          <ExerciseModel v-if="movement" :clip="movement.clip" :camera="movement.camera" @loaded="onLoaded" />
        </template>
      </template>
      <ExercisePlaybackControls v-if="state === 'ready'" class="bar" />
    </div>
    <div v-if="state === 'ready' || state === 'still'" class="legend">
      <p v-if="meta" class="mv"><span class="ms text-[15px]" aria-hidden="true">directions_run</span>Movement: {{ meta.title }}</p>
      <MuscleHighlighter v-if="state === 'ready'" :primary="primary" :secondary="secondary" />
      <EquipmentRenderer v-if="state === 'ready' && movement" :clip="movement.clip" />
    </div>
  </div>
</template>

<style scoped>
.v3d {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.stage {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background:
    radial-gradient(120% 80% at 50% 100%, color-mix(in oklch, var(--accent) 9%, transparent), transparent 70%),
    linear-gradient(180deg, color-mix(in oklch, var(--text) 3%, transparent), color-mix(in oklch, var(--text) 7%, transparent));
}
.cv {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  outline: none;
  cursor: grab;
}
.cv:active {
  cursor: grabbing;
}
.cv:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
  border-radius: var(--r2);
}
.bar {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
}
.over {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  color: var(--text2);
  font-size: 0.86em;
  text-align: center;
}
.spin {
  width: 16px;
  height: 16px;
  border: 2px solid color-mix(in oklch, var(--text) 18%, transparent);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
.still {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.note {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  color: var(--text2);
  font-size: 0.74em;
  text-align: center;
}
.mv {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  color: var(--text2);
  font-size: 0.78em;
}
.legend {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fs {
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background: var(--bg);
}
.fs .stage {
  flex: 1;
  min-height: 0;
}
</style>
