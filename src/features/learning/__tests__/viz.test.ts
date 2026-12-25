import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { PROGRAMS, simulate, toSource, type Op } from '../viz/eventLoop'

/** what real JavaScript (Node) prints for the program */
const realOrder = (ops: Op[], params: Record<string, number>) =>
  execFileSync(process.execPath, ['-e', toSource(ops, params)], { encoding: 'utf8', timeout: 10_000 }).trim().split('\n').filter(Boolean)
const simOrder = (ops: Op[], params: Record<string, number>) => simulate(ops, params).at(-1)!.state.console
const defaults = (p: (typeof PROGRAMS)[number]) => Object.fromEntries(p.params.map((x) => [x.key, x.value]))

describe('event loop simulation matches real JavaScript', () => {
  for (const p of PROGRAMS) {
    it(`${p.title}: same console order as Node`, () => {
      expect(simOrder(p.ops, defaults(p))).toEqual(realOrder(p.ops, defaults(p)))
    })
  }
  it('two timers: the same order as Node for many delays', () => {
    const p = PROGRAMS.find((x) => x.id === 'delays')!
    // a fixed spread of delay pairs (no randomness: the test is the same every day)
    const pairs = [[0, 0], [0, 30], [30, 0], [100, 20], [20, 100], [60, 60], [200, 10], [10, 200], [90, 110]]
    for (const [a, b] of pairs) expect(simOrder(p.ops, { a, b }), `${a}/${b}`).toEqual(realOrder(p.ops, { a, b }))
  })
  it('textbook orders', () => {
    expect(simOrder(PROGRAMS[0].ops, { t: 0 })).toEqual(['A', 'D', 'C', 'B'])
    expect(simOrder(PROGRAMS.find((x) => x.id === 'nested')!.ops, {})).toEqual(['start', 'P1', 'T1', 'P in T1', 'T2', 'T3'])
    expect(simOrder(PROGRAMS.find((x) => x.id === 'chain')!.ops, {})).toEqual(['work', 'm1', 'm2', 'timeout'])
  })
})

describe('event loop trace', () => {
  const steps = simulate(PROGRAMS[0].ops, { t: 0 })
  it('every step is a full snapshot with a note', () => {
    expect(steps.length).toBeGreaterThan(10)
    for (const s of steps) expect(s.note.length).toBeGreaterThan(5)
    expect(steps[0].state.stack.map((f) => f.label)).toEqual(['(script)'])
    expect(steps.at(-1)!.state).toMatchObject({ stack: [], webapis: [], micro: [], tasks: [], phase: 'done' })
  })
  it('code lines follow the program', () => {
    const src = toSource(PROGRAMS[0].ops, { t: 0 }).split('\n')
    const logged = steps.find((s) => s.state.console.join() === 'A')!
    expect(src[logged.line! - 1]).toBe('console.log("A")')
    const timer = steps.find((s) => s.state.webapis.length === 1)!
    expect(src[timer.line! - 1]).toBe('setTimeout(() => {')
  })
  it('the microtask runs before the 0 ms timer, and the queues show it', () => {
    const i = steps.findIndex((s) => s.state.console.includes('C'))
    expect(steps[i].state.tasks.length + steps[i].state.webapis.length).toBe(1)
  })
  it('stepping a trace never mutates earlier steps', () => {
    expect(steps[3].state.console.length).toBeLessThanOrEqual(steps[steps.length - 1].state.console.length)
    expect(steps[0].state.console).toEqual([])
  })
})

import { CALLBACKS, METHODS, realResult, simulate as simArray } from '../viz/arrayMethods'

describe('array methods match Array.prototype', () => {
  const inputs = [[1, 2, 3, 4, 5], [5, 4, 3], [], [-1, 6, 2], [2, 4, 6]]
  for (const m of METHODS)
    it(`${m}: every callback and input`, () => {
      for (const cb of CALLBACKS[m]) for (const input of inputs) for (const init of [0, 10]) {
        const steps = simArray(m, cb, input, init)
        expect(steps.at(-1)!.state.result, `${m} ${cb.src} [${input}] ${init}`).toBe(realResult(m, cb, input, init))
        expect(steps.at(-1)!.state.input).toEqual(input)
      }
    })
  it('find, some and every stop early, and say so', () => {
    const s = simArray('some', CALLBACKS.some[0], [1, 5, 2, 9])
    expect(s.at(-1)!.state.visited).toEqual([0, 1])
    expect(s.at(-1)!.note).toMatch(/2 elements were never visited/)
    expect(simArray('every', CALLBACKS.every[1], [1, 9, 2]).at(-1)!.state.visited).toEqual([0, 1])
  })
})

import { css, DEFAULTS } from '../viz/flexbox'
describe('flexbox CSS', () => {
  it('every setting is on the line it names', () => {
    const s = { ...DEFAULTS, direction: 'column' as const, justify: 'space-between' as const, gap: 12, grow: 2 }
    const { text, lineOf } = css(s)
    const rows = text.split('\n')
    expect(rows[lineOf.direction - 1]).toBe('  flex-direction: column;')
    expect(rows[lineOf.justify - 1]).toBe('  justify-content: space-between;')
    expect(rows[lineOf.gap - 1]).toBe('  gap: 12px;')
    expect(rows[lineOf.grow - 1]).toBe('  flex-grow: 2;')
  })
})

import { effectScope, nextTick, ref } from 'vue'
import { vi } from 'vitest'
import { usePlayer } from '../viz/player'
describe('player', () => {
  it('plays, steps, jumps to a line, keeps its place on new parameters', async () => {
    vi.useFakeTimers()
    const scope = effectScope()
    const steps = ref([0, 1, 2, 3].map((i) => ({ state: i, line: i === 2 ? 7 : null, note: `s${i}`, active: [] })))
    const p = scope.run(() => usePlayer(steps))!
    p.play()
    vi.advanceTimersByTime(1100)
    expect(p.index.value).toBe(1)
    p.speed.value = 2
    await nextTick()
    vi.advanceTimersByTime(560)
    expect(p.index.value).toBe(2)
    vi.advanceTimersByTime(5000)
    expect(p.index.value).toBe(3)
    expect(p.playing.value).toBe(false)
    p.toLine(7)
    expect(p.index.value).toBe(2)
    p.prev()
    p.prev()
    p.prev()
    expect(p.index.value).toBe(0)
    p.go(3)
    steps.value = steps.value.slice(0, 2)
    await nextTick()
    expect(p.index.value).toBe(1)
    scope.stop()
    vi.useRealTimers()
  })
})
