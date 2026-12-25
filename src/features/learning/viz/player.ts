/**
 * Moves through a simulation's trace: play / pause, step forward and back, go to a step or to the
 * first step on a code line, reset, speed. Only the index changes; the trace is never recomputed.
 * Playing advances one step every 1.1 s / speed and stops at the end; the caller pauses it when
 * its screen is hidden. Rebuilding the trace (new parameters) keeps the position when it can.
 */
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { Step } from './types'

export const SPEEDS = [0.5, 1, 2] as const

export function usePlayer<S>(steps: Ref<Step<S>[]>) {
  const index = ref(0)
  const playing = ref(false)
  const speed = ref<(typeof SPEEDS)[number]>(1)
  let timer: ReturnType<typeof setTimeout> | undefined
  const last = computed(() => Math.max(0, steps.value.length - 1))
  const step = computed(() => steps.value[Math.min(index.value, last.value)])
  const atEnd = computed(() => index.value >= last.value)

  const tick = () => {
    clearTimeout(timer)
    if (!playing.value) return
    timer = setTimeout(() => {
      if (index.value >= last.value) return void (playing.value = false)
      index.value++
      tick()
    }, 1100 / speed.value)
  }
  const play = () => {
    if (atEnd.value) index.value = 0
    playing.value = true
    tick()
  }
  const pause = () => {
    playing.value = false
    clearTimeout(timer)
  }
  const toggle = () => (playing.value ? pause() : play())
  const go = (i: number) => (index.value = Math.max(0, Math.min(last.value, i)))
  const next = () => (pause(), go(index.value + 1))
  const prev = () => (pause(), go(index.value - 1))
  const reset = () => (pause(), go(0))
  /** the first step at or after the current one that runs this line (wrapping round) */
  const toLine = (line: number) => {
    pause()
    const n = steps.value.length
    for (let k = 1; k <= n; k++) {
      const i = (index.value + k) % n
      if (steps.value[i].line === line) return go(i)
    }
  }
  watch(speed, () => playing.value && tick())
  watch(steps, (s, old) => {
    // new parameters: keep the same position, as far as the new trace goes
    if (old && s !== old) go(Math.min(index.value, s.length - 1))
  })
  onBeforeUnmount(() => clearTimeout(timer))
  return { index, playing, speed, step, last, atEnd, play, pause, toggle, go, next, prev, reset, toLine }
}
export type Player = ReturnType<typeof usePlayer>
