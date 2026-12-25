/**
 * Vue port of Gauge UI's context and animated value (components/gauge/context.tsx and
 * use-animated-value.ts @ 116ae95, MIT © 2026 Thordur, see ./LICENSE). The geometry
 * (math.ts, scale.ts) and the spring/tween (transition.ts) are the original files unchanged.
 *
 * Differences from the React original: provide/inject instead of a React context, a Vue ref
 * driven by requestAnimationFrame instead of state; no wrap/range support (Spasta gauges show a
 * single reading on an open domain). Reduced motion snaps, as in the original.
 */
import { computed, inject, onBeforeUnmount, provide, ref, watch, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import { clamp, valueToAngle } from './math'
import { arcScale, lineScale, type GaugeOrientation, type GaugeScale } from './scale'
import { easingFunction, resolveTransition, springPhysics, stepSpring, type GaugeTransition, type SpringState } from './transition'

export type { GaugeTransition } from './transition'

export interface GaugeCtx {
  /** the value drawn this frame (animated), clamped to the domain */
  value: number
  /** the value the gauge is heading for */
  target: number
  min: number
  max: number
  scale: GaugeScale
  positionOf: (v: number) => number
  shape: 'round' | 'linear'
}

const KEY: InjectionKey<ComputedRef<GaugeCtx>> = Symbol('gauge')

export function useGauge(): ComputedRef<GaugeCtx> {
  const g = inject(KEY, null)
  if (!g) throw new Error('Gauge primitives must be rendered inside <Gauge> or <LinearGauge>.')
  return g
}

const reduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Follows `target` with the transition; returns the value to draw. Snaps with reduced motion. */
export function useAnimatedValue(target: () => number, transition: () => GaugeTransition | boolean | undefined, span: () => number, initial?: number): Ref<number> {
  const shown = ref(initial ?? target())
  let spring: SpringState = { value: shown.value, velocity: 0 }
  let frame = 0
  const run = () => {
    cancelAnimationFrame(frame)
    const config = resolveTransition(transition())
    const goal = target()
    if (!config || reduced() || typeof requestAnimationFrame !== 'function') {
      spring = { value: goal, velocity: 0 }
      shown.value = goal
      return
    }
    const precision = Math.max(span(), 1e-6) * 1e-4
    const from = spring.value
    let last = performance.now()
    const start = last
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      let done: boolean
      if (config.type === 'spring') {
        const next = stepSpring(spring, goal, springPhysics(config), dt, precision)
        spring = next.state
        done = next.done
      } else {
        const duration = Math.max(config.duration ?? 0.5, 1e-3)
        const p = Math.min((now - start) / 1000 / duration, 1)
        spring = { value: from + (goal - from) * easingFunction(config.ease)(p), velocity: 0 }
        done = p >= 1
      }
      if (done) spring = { value: goal, velocity: 0 }
      shown.value = spring.value
      if (!done) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  watch([target, () => JSON.stringify(transition() ?? null)], run, { immediate: true })
  onBeforeUnmount(() => cancelAnimationFrame(frame))
  return shown
}

export interface ReadingProps {
  value: number
  min?: number
  max?: number
  transition?: GaugeTransition | boolean
  initialValue?: number
}

function reading(p: ReadingProps) {
  const min = () => p.min ?? 0
  const max = () => p.max ?? 100
  const target = () => clamp(p.value, Math.min(min(), max()), Math.max(min(), max()))
  const init = p.initialValue === undefined ? undefined : clamp(p.initialValue, Math.min(min(), max()), Math.max(min(), max()))
  const shown = useAnimatedValue(target, () => p.transition, () => Math.abs(max() - min()), init)
  return { min, max, target, shown }
}

/** Round gauge context (Gauge.vue). Angles are gauge degrees: 0 = six o'clock, clockwise. */
export function provideRoundGauge(p: ReadingProps & { startAngle?: number; endAngle?: number; radius?: number }) {
  const r = reading(p)
  const ctx = computed<GaugeCtx>(() => {
    const a0 = p.startAngle ?? 40
    const a1 = p.endAngle ?? 320
    const radius = p.radius ?? 200
    const positionOf = (v: number) => valueToAngle(v, r.min(), r.max(), a0, a1)
    return { value: r.shown.value, target: r.target(), min: r.min(), max: r.max(), scale: arcScale(radius, a0, a1), positionOf, shape: 'round' }
  })
  provide(KEY, ctx)
  return ctx
}

/** Linear gauge context (LinearGauge.vue): a bar of `length` centred on the origin. */
export function provideLinearGauge(p: ReadingProps & { orientation?: GaugeOrientation; length?: number }) {
  const r = reading(p)
  const ctx = computed<GaugeCtx>(() => {
    const scale = lineScale(p.orientation ?? 'horizontal', p.length ?? 400)
    const positionOf = (v: number) => valueToAngle(v, r.min(), r.max(), scale.start, scale.end)
    return { value: r.shown.value, target: r.target(), min: r.min(), max: r.max(), scale, positionOf, shape: 'linear' }
  })
  provide(KEY, ctx)
  return ctx
}
