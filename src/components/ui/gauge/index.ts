/**
 * Gauge UI for Vue: a port of the composable SVG gauge primitives of Gauge UI
 * (https://github.com/doddiskula/gauge-ui @ 116ae95, MIT © 2026 Thordur, see ./LICENSE).
 * Gauge UI ships as a shadcn registry of React components, which cannot be installed into a Vue
 * app, so the React parts are rewritten here with the same props, defaults and geometry; the
 * framework-free files (math.ts, scale.ts, transition.ts) are the originals.
 *
 *   <Gauge :value="72" :start-angle="40" :end-angle="320" transition>
 *     <GaugeTrack /> <GaugeArc color="var(--accent)" /> <GaugeValue />
 *   </Gauge>
 *
 * Ported: Gauge (fit square | content), LinearGauge, GaugeTrack, GaugeArc, GaugeTicks,
 * GaugeText, GaugeValue. Not ported (not used by Spasta yet): ranges, wrap/rotate, stack, zones,
 * needles, dots, marks, tick labels, tooltip, control, inset. Colours are theme variables passed
 * by the caller; the read-only gauge gets role="meter" from the caller (the original has none).
 */
import { defineComponent, h, type PropType } from 'vue'
import { arcBox } from './math'
import { provideLinearGauge, provideRoundGauge, useGauge, type GaugeTransition } from './context'
import type { GaugeOrientation } from './scale'

const reading = {
  value: { type: Number, required: true as const },
  min: { type: Number, default: 0 },
  max: { type: Number, default: 100 },
  transition: { type: [Boolean, Object] as PropType<GaugeTransition | boolean>, default: undefined },
  initialValue: { type: Number, default: undefined },
}

/** Root of a round gauge: an SVG centred on the origin that publishes the reading to its parts. */
export const Gauge = defineComponent({
  name: 'Gauge',
  props: {
    ...reading,
    startAngle: { type: Number, default: 40 },
    endAngle: { type: Number, default: 320 },
    radius: { type: Number, default: 200 },
    padding: { type: Number, default: 48 },
    fit: { type: String as PropType<'square' | 'content'>, default: 'square' },
  },
  setup(props, { slots }) {
    provideRoundGauge(props)
    return () => {
      const half = props.radius + props.padding
      const box = props.fit === 'content' ? arcBox(props.radius, props.startAngle, props.endAngle, props.padding) : { x: -half, y: -half, width: 2 * half, height: 2 * half }
      return h(
        'svg',
        {
          viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
          preserveAspectRatio: 'xMidYMid meet',
          class: ['overflow-visible', props.fit === 'content' ? 'max-h-full w-full' : 'h-full w-full'],
          style: props.fit === 'content' ? { aspectRatio: `${box.width} / ${box.height}` } : undefined,
        },
        slots.default?.(),
      )
    }
  },
})

type Pad = number | { top?: number; right?: number; bottom?: number; left?: number }

/** Root of a straight gauge (a bar), with the same parts as a round one. */
export const LinearGauge = defineComponent({
  name: 'LinearGauge',
  props: {
    ...reading,
    orientation: { type: String as PropType<GaugeOrientation>, default: 'horizontal' },
    length: { type: Number, default: 400 },
    padding: { type: [Number, Object] as PropType<Pad>, default: 32 },
  },
  setup(props, { slots }) {
    provideLinearGauge(props)
    return () => {
      const p = typeof props.padding === 'number' ? { top: props.padding, right: props.padding, bottom: props.padding, left: props.padding } : { top: 0, right: 0, bottom: 0, left: 0, ...props.padding }
      const half = props.length / 2
      const vertical = props.orientation === 'vertical'
      const box = vertical
        ? { x: -p.left, y: -half - p.top, width: p.left + p.right, height: props.length + p.top + p.bottom }
        : { x: -half - p.left, y: -p.top, width: props.length + p.left + p.right, height: p.top + p.bottom }
      return h(
        'svg',
        {
          viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
          preserveAspectRatio: 'xMidYMid meet',
          class: ['overflow-visible', vertical ? 'h-full w-auto' : 'h-auto w-full'],
          style: { aspectRatio: `${box.width} / ${box.height}` },
        },
        slots.default?.(),
      )
    }
  },
})

const stroke = {
  width: { type: Number, default: 24 },
  color: { type: String, default: 'currentColor' },
  cap: { type: String as PropType<'round' | 'butt' | 'square'>, default: 'round' },
  offset: { type: Number, default: 0 },
}

/** The whole scale as a background. */
export const GaugeTrack = defineComponent({
  name: 'GaugeTrack',
  props: { ...stroke, opacity: { type: Number, default: 0.15 } },
  setup(props) {
    const g = useGauge()
    return () => h('path', { d: g.value.scale.path(g.value.scale.start, g.value.scale.end, props.offset), fill: 'none', stroke: props.color, 'stroke-opacity': props.opacity, 'stroke-width': props.width, 'stroke-linecap': props.cap })
  },
})

/** The filled arc from `min` (or `from`) to the value (or `to`). */
export const GaugeArc = defineComponent({
  name: 'GaugeArc',
  props: { ...stroke, opacity: { type: Number, default: 1 }, from: { type: Number, default: undefined }, to: { type: Number, default: undefined }, reverse: { type: Boolean, default: false } },
  setup(props) {
    const g = useGauge()
    return () => {
      const { min, max, value, scale, positionOf } = g.value
      const tail = props.from ?? min
      const head = props.to ?? value
      const lo = Math.min(tail, head)
      const hi = Math.max(tail, head)
      const [a0, a1] = props.reverse ? [positionOf(max - (hi - lo)), positionOf(max)] : [positionOf(lo), positionOf(hi)]
      const d = scale.path(a0, a1, props.offset)
      if (!d) return null
      return h('path', { d, fill: 'none', stroke: props.color, 'stroke-opacity': props.opacity, 'stroke-width': props.width, 'stroke-linecap': props.cap })
    }
  },
})

/** Evenly spaced tick marks (count intervals, count + 1 ticks). */
export const GaugeTicks = defineComponent({
  name: 'GaugeTicks',
  props: { count: { type: Number, default: 10 }, length: { type: Number, default: 12 }, width: { type: Number, default: 2 }, color: { type: String, default: 'currentColor' }, opacity: { type: Number, default: 1 }, offset: { type: Number, default: 0 } },
  setup(props) {
    const g = useGauge()
    return () => {
      const { min, max, scale, positionOf } = g.value
      const n = Math.max(1, Math.round(props.count))
      const values = Array.from({ length: n + 1 }, (_, i) => min + ((max - min) * i) / n)
      if (scale.closed) values.pop()
      const half = props.length / 2
      return h(
        'g',
        { stroke: props.color, 'stroke-opacity': props.opacity, 'stroke-width': props.width, 'stroke-linecap': 'round' },
        values.map((v, i) => {
          const a = scale.point(positionOf(v), props.offset - half)
          const b = scale.point(positionOf(v), props.offset + half)
          return h('line', { key: i, x1: a.x, y1: a.y, x2: b.x, y2: b.y })
        }),
      )
    }
  },
})

const text = {
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  fontSize: { type: Number, default: 24 },
  color: { type: String, default: 'currentColor' },
  weight: { type: Number, default: 550 },
  anchor: { type: String as PropType<'start' | 'middle' | 'end'>, default: 'middle' },
}

/** A free-standing label on the gauge (SVG units, y down). */
export const GaugeText = defineComponent({
  name: 'GaugeText',
  props: text,
  setup(props, { slots }) {
    return () => h('text', { x: props.x, y: props.y, fill: props.color, 'font-size': props.fontSize, 'font-weight': props.weight, 'text-anchor': props.anchor, 'dominant-baseline': 'central' }, slots.default?.())
  },
})

/** The current (animated) value as text. */
export const GaugeValue = defineComponent({
  name: 'GaugeValue',
  props: { ...text, fontSize: { type: Number, default: 96 }, weight: { type: Number, default: 650 }, decimals: { type: Number, default: 0 }, format: { type: Function as PropType<(v: number) => string>, default: undefined } },
  setup(props) {
    const g = useGauge()
    return () => {
      const v = g.value.value
      return h('text', { x: props.x, y: props.y, fill: props.color, 'font-size': props.fontSize, 'font-weight': props.weight, 'text-anchor': props.anchor, 'dominant-baseline': 'central', class: 'tabular-nums' }, props.format ? props.format(v) : v.toFixed(props.decimals))
    }
  },
})
