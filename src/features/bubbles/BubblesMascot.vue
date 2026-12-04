<script lang="ts">
/**
 * Bubbles, the cloud mascot (prototype `Bub`). A 120×100 SVG: soft cloud body with
 * an iridescent rim, face per mood, orbiting soap bubbles and mood badges.
 * Tint follows the theme's cosmic palette; `theme.bub` scales animation speed;
 * it is static with `still`, reduced motion, motion 0 or "Static Bubbles".
 */
import { computed, defineComponent, h, type PropType, type VNode } from 'vue'
import { useTheme } from '@/stores/theme'
import type { BubbleState } from './types'

let BUBN = 0
type Attrs = Record<string, unknown>
/** SVG attribute names must be kebab-case in Vue; viewBox/stdDeviation keep their case. */
const KEEP = new Set(['viewBox', 'stdDeviation', 'style', 'key'])
const kebab = (a: Attrs | null): Attrs | null => {
  if (!a) return a
  const o: Attrs = {}
  for (const k in a) {
    if (a[k] === undefined) continue
    o[KEEP.has(k) ? k : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())] = a[k]
  }
  return o
}
const s = (tag: string, a: Attrs | null, ...kids: (VNode | VNode[] | string | null)[]) =>
  h(tag, kebab(a), kids.flat().filter((x): x is VNode | string => x != null))

export default defineComponent({
  name: 'BubblesMascot',
  props: {
    size: { type: Number, required: true },
    state: { type: String as PropType<BubbleState>, required: true },
    /** voice amplitude 0..1 (mouth, glow, bubble size) */
    amp: { type: Number, default: 0 },
    /** viseme mouth openness 0..1; overrides amp for the mouth */
    vis: { type: Number as PropType<number | null>, default: null },
    still: { type: Boolean, default: false },
  },
  setup(p) {
    const theme = useTheme()
    const id = 'bb' + BUBN++
    const R = computed(() => !!(p.still || theme.still || theme.theme.staticBub))
    const I = computed(() => Math.max(0.3, theme.theme.bub ?? 1))

    return () => {
      const size = p.size
      const st = p.state
      const reduce = R.value
      const int = I.value
      const T0 = theme.tint
      const small = size < 30
      const tiny = size < 20
      const off = st === 'disconnected'
      const err = st === 'error' || st === 'concerned'
      const mid = off ? '#d3d6dc' : T0.mid
      const low = off ? '#a9afb9' : T0.low
      const rim = off ? ['#c8ccd3', '#b9bec7', '#d6d9de'] : T0.rim
      const A = (n: string, d: number, e?: string) => (reduce ? 'none' : `${n} ${(d / int).toFixed(2)}s ${e || 'ease-in-out'} infinite`)
      const bodyAnim =
        small && (st === 'idle' || st === 'suggestion') ? 'none'
        : st === 'happy' ? A('bBounce', 0.9)
        : st === 'sleeping' ? A('bBreath', 4.6)
        : st === 'listening' ? A('bLean', 2.2)
        : st === 'awaiting' || st === 'shy' ? A('bTilt', 2.6)
        : st === 'thinking' || st === 'analyzing' ? A('bThink', 3.2)
        : st === 'speaking' || off || st === 'interrupted' ? 'none'
        : A('bFloat', 4.4)
      const ink = '#28304a'
      const amp = Math.max(0, Math.min(1, p.amp || 0))
      const open = p.vis != null ? Math.max(0, Math.min(1, p.vis)) : amp
      const EY = 57
      const round = { strokeLinecap: 'round' }

      // eyes
      const eyes: VNode[] = [48, 72].map((x, i) => {
        if (st === 'sleeping' || st === 'shy')
          return s('path', { key: 'e' + i, d: `M${x - 5} ${EY} Q${x} ${EY + 4.5} ${x + 5} ${EY}`, stroke: ink, strokeWidth: 2.3, fill: 'none', ...round })
        if (st === 'happy')
          return s('path', { key: 'e' + i, d: `M${x - 5} ${EY + 2} Q${x} ${EY - 5} ${x + 5} ${EY + 2}`, stroke: ink, strokeWidth: 2.5, fill: 'none', ...round })
        const ry = st === 'listening' || st === 'interrupted' ? 7.2 : st === 'analyzing' ? 3.4 : err ? 5.2 : 6.2
        const rx = st === 'listening' ? 5.1 : 4.6
        const dx = st === 'thinking' ? -1.8 : st === 'awaiting' ? 1.4 : 0
        const dy = st === 'thinking' ? -2 : st === 'awaiting' ? -0.6 : 0
        return s(
          'g',
          { key: 'e' + i, style: { transformOrigin: `${x}px ${EY}px`, transformBox: 'view-box', animation: reduce || small ? 'none' : 'bBlink 5.2s infinite' } },
          s('ellipse', { cx: x + dx, cy: EY + dy, rx, ry, fill: ink }),
          s('circle', { cx: x + dx + 1.6, cy: EY + dy - ry * 0.38, r: small ? 1.3 : 1.9, fill: '#fff' }),
          small ? null : s('circle', { cx: x + dx - 1.4, cy: EY + dy + ry * 0.42, r: 0.9, fill: '#fff', opacity: 0.75 }),
        )
      })

      const brows: VNode[] = err
        ? [
            s('path', { key: 'b1', d: 'M42 47.5 L52 45', stroke: ink, strokeWidth: 1.8, ...round }),
            s('path', { key: 'b2', d: 'M78 47.5 L68 45', stroke: ink, strokeWidth: 1.8, ...round }),
          ]
        : st === 'awaiting'
          ? [s('path', { key: 'b1', d: 'M66 45.5 Q71 42.5 76 45', stroke: ink, strokeWidth: 1.6, fill: 'none', ...round })]
          : []

      let mouth: VNode
      if (st === 'speaking') mouth = s('ellipse', { cx: 60, cy: 67.5, rx: 3.4 + open * 2.2, ry: 1 + open * 4.6, fill: '#3a2436' })
      else if (st === 'listening' || st === 'interrupted') mouth = s('ellipse', { cx: 60, cy: 67.5, rx: 2.4, ry: st === 'interrupted' ? 3 : 1.8, fill: '#3a2436' })
      else if (err) mouth = s('path', { d: 'M55 70 Q60 65.5 65 70', stroke: ink, strokeWidth: 2.1, fill: 'none', ...round })
      else if (st === 'thinking') mouth = s('path', { d: 'M56 68 Q59.5 69 64 66.5', stroke: ink, strokeWidth: 2.1, fill: 'none', ...round })
      else if (off || st === 'analyzing') mouth = s('path', { d: 'M56 67.5 L64 67.5', stroke: ink, strokeWidth: 2.1, ...round })
      else if (st === 'happy') mouth = s('path', { d: 'M53 64.5 Q60 74 67 64.5 Z', stroke: ink, strokeWidth: 2, fill: '#ff8fa3', strokeLinejoin: 'round' })
      else if (st === 'sleeping' || st === 'shy') mouth = s('path', { d: 'M57 67 Q60 68.6 63 67', stroke: ink, strokeWidth: 2, fill: 'none', ...round })
      else mouth = s('path', { d: 'M54 65.5 Q60 71 66 65.5', stroke: ink, strokeWidth: 2.2, fill: 'none', ...round })

      const shapes = (k: string) => [
        s('circle', { key: k + 1, cx: 34, cy: 60, r: 21 }),
        s('circle', { key: k + 2, cx: 56, cy: 44, r: 27 }),
        s('circle', { key: k + 3, cx: 81, cy: 46, r: 20 }),
        s('circle', { key: k + 4, cx: 91, cy: 63, r: 17 }),
        s('rect', { key: k + 5, x: 16, y: 54, width: 88, height: 30, rx: 15 }),
      ]
      const bub = (k: string, cx: number, cy: number, r: number, style: Record<string, unknown>) =>
        s(
          'g',
          { key: k, style },
          s('circle', { cx, cy, r, fill: `url(#${id}b)`, stroke: 'rgba(255,255,255,.75)', strokeWidth: 0.5 }),
          s('circle', { cx: cx - r * 0.36, cy: cy - r * 0.38, r: Math.max(0.5, r * 0.28), fill: '#fff', opacity: 0.9 }),
        )

      // orbiting / rising soap bubbles
      const orb: VNode[] = []
      if (!small && !off) {
        if (st === 'sleeping')
          [[0, 2.4], [1.4, 3.1], [2.8, 2.2]].forEach((b, i) =>
            orb.push(
              bub('z' + i, 96, 30, b[1], {
                transformOrigin: '96px 30px',
                transformBox: 'view-box',
                animation: reduce ? 'none' : `bRise ${(3.6 / int).toFixed(2)}s ease-out ${-b[0]}s infinite`,
              }),
            ),
          )
        else {
          const think = st === 'thinking' || st === 'analyzing'
          ;[[110, 30, 5], [8, 36, 3.8], [113, 72, 3.2], [10, 80, 2.8], [100, 8, 2.4]].forEach((b, i) => {
            const r = b[2] + (st === 'listening' || st === 'speaking' ? amp * 1.8 : 0)
            orb.push(
              bub('o' + i, b[0], b[1], r, {
                transformOrigin: '60px 56px',
                transformBox: 'view-box',
                animation: reduce
                  ? 'none'
                  : think
                    ? `bOrbit ${(3.2 / int).toFixed(2)}s linear ${-i * 0.64}s infinite`
                    : `bDrift ${((3 + i * 0.7) / int).toFixed(2)}s ease-in-out ${-i * 0.9}s infinite`,
                opacity: err ? 0.5 : 0.95,
              }),
            )
          })
        }
      }

      // badges and extras
      const ex: VNode[] = []
      const badge = (k: string, fill: string, txt: string, tc: string, stroke?: string) =>
        s(
          'g',
          { key: k },
          s('circle', { cx: 106, cy: 16, r: 8.5, fill, stroke: stroke || 'rgba(255,255,255,.9)', strokeWidth: 1.2 }),
          s('text', { x: 106, y: 20.2, textAnchor: 'middle', fontSize: 11.5, fontWeight: 700, fill: tc, fontFamily: 'system-ui,sans-serif' }, txt),
        )
      if (st === 'suggestion')
        ex.push(
          s(
            'g',
            { key: 'sg' },
            s('circle', { cx: 106, cy: 16, r: 7.5, fill: 'var(--accent)', stroke: '#fff', strokeWidth: 1.4 }),
            s('circle', { cx: 106, cy: 16, r: 2.4, fill: '#fff' }),
          ),
        )
      if (st === 'awaiting') ex.push(badge('aw', '#fff', '?', 'var(--accent)', 'var(--accent)'))
      if (st === 'error') ex.push(badge('er', 'var(--warn)', '!', '#2a1a00'))
      if (off) ex.push(s('path', { key: 'x', d: 'M101 11 l9 9 M110 11 l-9 9', stroke: 'var(--bad)', strokeWidth: 2.4, ...round }))
      if (st === 'shy')
        ex.push(
          s('ellipse', { key: 'bl1', cx: 39, cy: 65, rx: 5.5, ry: 2.8, fill: '#ff8fbf', opacity: 0.55 }),
          s('ellipse', { key: 'bl2', cx: 81, cy: 65, rx: 5.5, ry: 2.8, fill: '#ff8fbf', opacity: 0.55 }),
        )
      if (st === 'happy' && !small && !reduce)
        [[22, 18], [100, 14], [112, 48], [8, 52]].forEach((b, i) =>
          ex.push(
            s('circle', {
              key: 'h' + i, cx: b[0], cy: b[1], r: 3, fill: `url(#${id}b)`, stroke: 'rgba(255,255,255,.8)', strokeWidth: 0.5,
              style: { transformOrigin: `${b[0]}px ${b[1]}px`, transformBox: 'view-box', animation: `bBurst 1.1s ease-out ${i * 0.12}s both` },
            }),
          ),
        )
      if (st === 'analyzing' && !small)
        ex.push(
          s('rect', {
            key: 'scan', x: 22, y: 36, width: 76, height: 2, rx: 1, fill: 'var(--accent)', opacity: 0.45,
            style: { animation: reduce ? 'none' : 'bScan 1.6s ease-in-out infinite' },
          }),
        )

      const gOp = off ? 0 : err ? 0.22 : st === 'speaking' ? 0.45 + amp * 0.45 : st === 'listening' ? 0.75 : st === 'happy' ? 0.8 : 0.5
      const glow = tiny
        ? null
        : s('ellipse', {
            key: 'gl', cx: 60, cy: 58, rx: 58 + amp * 8, ry: 46 + amp * 6, fill: `url(#${id}w)`, opacity: gOp,
            style: { animation: (st === 'thinking' || st === 'analyzing') && !reduce ? 'bPulse 2.4s ease-in-out infinite' : 'none' },
          })

      const body = s(
        'g',
        {
          style: {
            transformOrigin: '60px 62px',
            transformBox: 'view-box',
            animation: bodyAnim,
            transform: st === 'speaking' ? `translateY(${(-amp * 1.8).toFixed(2)}px) scale(${(1 + amp * 0.035).toFixed(3)})` : undefined,
          },
        },
        tiny ? null : s('g', { fill: `url(#${id}r)`, opacity: 0.85, transform: 'translate(60 60) scale(1.045) translate(-60 -60)' }, shapes('r')),
        s('g', { fill: `url(#${id}g)`, filter: size > 40 ? `url(#${id}f)` : undefined }, shapes('g')),
        tiny ? null : s('g', { fill: `url(#${id}s)` }, shapes('s')),
        s('ellipse', { cx: 47, cy: 27, rx: 11, ry: 4.6, fill: '#fff', opacity: 0.85, transform: 'rotate(-18 47 27)' }),
        small ? null : s('ellipse', { cx: 70, cy: 24, rx: 3.4, ry: 1.8, fill: '#fff', opacity: 0.7, transform: 'rotate(-10 70 24)' }),
        small ? null : s('path', { d: 'M30 80 Q60 88 92 78', stroke: '#fff', strokeOpacity: 0.4, strokeWidth: 2, fill: 'none', ...round }),
        tiny ? null : s('ellipse', { cx: 39, cy: 66, rx: 5.5, ry: 3.2, fill: '#ff9fb8', opacity: off ? 0.15 : 0.6 }),
        tiny ? null : s('ellipse', { cx: 81, cy: 66, rx: 5.5, ry: 3.2, fill: '#ff9fb8', opacity: off ? 0.15 : 0.6 }),
        brows,
        eyes,
        mouth,
      )

      const S = (o: string, c: string, op?: number) => s('stop', { offset: o, style: { stopColor: c, stopOpacity: op ?? 1 } })
      return s(
        'svg',
        {
          width: size,
          height: Math.round(size * 0.84),
          viewBox: '0 0 120 100',
          'aria-hidden': 'true',
          style: { overflow: 'visible', display: 'block', flex: 'none', filter: off ? 'grayscale(1)' : undefined },
        },
        s(
          'defs',
          null,
          s('radialGradient', { id: id + 'g', cx: 0.38, cy: 0.28, r: 0.9 }, S('0%', '#ffffff'), S('42%', '#f7f9ff'), S('78%', mid), S('100%', low)),
          s('linearGradient', { id: id + 's', x1: 0, y1: 0, x2: 0, y2: 1 }, S('0%', '#ffffff', 0), S('62%', '#ffffff', 0), S('100%', '#5a50aa', 0.22)),
          s('linearGradient', { id: id + 'r', x1: 0, y1: 0, x2: 1, y2: 1 }, S('0%', rim[0]), S('50%', rim[1]), S('100%', rim[2])),
          s('radialGradient', { id: id + 'b', cx: 0.42, cy: 0.4, r: 0.6 }, S('0%', '#ffffff', 0.12), S('70%', rim[1], 0.2), S('92%', rim[0], 0.75), S('100%', rim[2], 0.1)),
          s('radialGradient', { id: id + 'w' }, S('0%', T0.glow, 0.55), S('100%', T0.glow, 0)),
          s(
            'filter',
            { id: id + 'f', x: '-20%', y: '-20%', width: '140%', height: '150%' },
            s('feDropShadow', { dx: 0, dy: 3, stdDeviation: 3, floodColor: '#4a5a9a', floodOpacity: 0.28 }),
          ),
        ),
        glow,
        orb,
        body,
        ex,
      )
    }
  },
})
</script>
