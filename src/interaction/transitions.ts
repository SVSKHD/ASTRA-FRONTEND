/**
 * Directional screen transitions without remounting.
 *
 * Every screen a user has visited stays mounted (state, scroll position, half-typed
 * input and in-flight requests survive). Switching runs two compositor-only animations
 * (transform + opacity) through the Web Animations API: the incoming pane slides in from
 * the direction of travel on a spring curve while the outgoing pane drifts the other way
 * and fades. Rapid switching cancels the running animations and starts from wherever the
 * panes are, so nothing flashes or stacks up.
 *
 * Hidden panes use `content-visibility: hidden` (rendering skipped, layout and scroll kept);
 * see `.pane` in interaction.css.
 */
import { device } from './device'

/** CSS spring easing (matches --ease-spring); WAAPI falls back to a bezier where linear() is unknown. */
export const SPRING_EASE =
  'linear(0, 0.001, 0.046, 0.139, 0.259, 0.391, 0.522, 0.644, 0.753, 0.845, 0.92, 0.977, 1.019, 1.047, 1.064, 1.071, 1.072, 1.068, 1.061, 1.052, 1.042, 1.033, 1.024, 1.017, 1.01, 1.005, 1.001, 0.998, 0.996, 0.995, 0.995, 0.995, 0.995, 0.996, 0.996, 0.997, 0.998, 0.998, 0.999, 0.999, 1, 1, 1, 1)'
const SOFT_EASE = 'cubic-bezier(.2,.9,.25,1)'
let linearOk: boolean | null = null
function ease() {
  if (linearOk == null) linearOk = typeof CSS !== 'undefined' && !!CSS.supports?.('transition-timing-function', 'linear(0, 1)')
  return linearOk ? SPRING_EASE : SOFT_EASE
}

export interface PaneMotion {
  /** call after the DOM shows the new pane (nextTick) */
  run(incoming: HTMLElement | null | undefined, outgoing: HTMLElement | null | undefined, dir: number, scale?: number): void
}

export function paneMotion(opts: { distance?: number; duration?: number } = {}): PaneMotion {
  const dist = opts.distance ?? 26
  const dur = opts.duration ?? 460
  let live: Animation[] = []
  return {
    run(incoming, outgoing, dir, scale = 1) {
      live.forEach((a) => a.cancel())
      live = []
      if (!scale || device.reducedMotion() || typeof Element === 'undefined' || !Element.prototype.animate) return
      const d = Math.round(dur * scale)
      if (Math.abs(dir) === 2 || !dir) {
        if (incoming)
          live.push(incoming.animate([{ opacity: 0, transform: 'translateY(10px) scale(.99)' }, { opacity: 1, transform: 'none' }], { duration: d, easing: SOFT_EASE }))
        return
      }
      const s = Math.sign(dir)
      if (incoming)
        live.push(
          incoming.animate(
            [
              { opacity: 0, transform: `translate3d(${s * dist}px,0,0) scale(.985)` },
              { opacity: 1, offset: 0.55 },
              { opacity: 1, transform: 'none' },
            ],
            { duration: d, easing: ease() },
          ),
        )
      if (outgoing) {
        // the leaving pane stays painted for the length of its exit, above nothing interactive
        outgoing.dataset.leaving = ''
        const a = outgoing.animate(
          [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: `translate3d(${-s * dist * 0.6}px,0,0) scale(.985)` },
          ],
          { duration: Math.round(d * 0.55), easing: 'cubic-bezier(.4,0,.6,1)' },
        )
        const done = () => delete outgoing.dataset.leaving
        a.addEventListener('finish', done)
        a.addEventListener('cancel', done)
        live.push(a)
      }
    },
  }
}
