import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import { arcPath, polar, valueToAngle } from '@/components/ui/gauge/math'
import { Gauge, GaugeArc, GaugeTrack, GaugeValue } from '@/components/ui/gauge'
import { parseIntervals } from '../engine'
import { activity, begin, finish, orbState, step, track } from '../activity'
import LearningGauge from '../LearningGauge.vue'

const src = resolve(__dirname, '../../..')
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : files(p)) : /\.(vue|ts)$/.test(f) ? [p] : []
  })

describe('Gauge UI port', () => {
  it('keeps the original geometry: 0° is six o’clock, clockwise', () => {
    expect(polar(100, 0)).toEqual({ x: 0, y: 100 })
    expect(polar(100, 90)).toEqual({ x: -100, y: 0 })
    expect(polar(100, 180).y).toBe(-100)
    expect(Math.abs(polar(100, 180).x)).toBe(0)
    expect(valueToAngle(50, 0, 100, 50, 310)).toBe(180)
    expect(valueToAngle(150, 0, 100, 50, 310)).toBe(310) // clamped
    // sweeps over 180° are split so a full ring renders
    expect(arcPath(10, 0, 360).match(/A /g)?.length).toBe(2)
    expect(arcPath(10, 0, 0)).toBe('')
  })

  it('renders an arc only up to the value, and the value as text', async () => {
    const w = mount({ render: () => h(Gauge, { value: 40, startAngle: 50, endAngle: 310, radius: 80 }, () => [h(GaugeTrack), h(GaugeArc, { color: 'red' }), h(GaugeValue, { format: (v: number) => Math.round(v) + '%' })]) })
    await nextTick()
    const paths = w.findAll('path')
    expect(paths).toHaveLength(2)
    expect(paths[0].attributes('d')).not.toBe(paths[1].attributes('d'))
    expect(w.find('text').text()).toBe('40%')
  })
})

describe('LearningGauge', () => {
  it('shows no number without evidence (never 0%)', () => {
    const w = mount(LearningGauge, { props: { ind: { key: 'coding_accuracy', value: null, n: 0, basis: 'x' }, label: 'Coding accuracy' } })
    expect(w.text()).toContain('No evidence yet')
    expect(w.text()).not.toContain('0%')
    expect(w.find('[role="meter"]').attributes('aria-valuenow')).toBeUndefined()
    expect(w.findAll('path')).toHaveLength(1) // the track only
  })
  it('shows the measured value with its answer count', () => {
    const w = mount(LearningGauge, { props: { ind: { key: 'coding_accuracy', value: 0.5, n: 2, basis: 'First attempts' }, label: 'Coding accuracy' } })
    expect(w.find('[role="meter"]').attributes('aria-valuenow')).toBe('50')
    expect(w.text()).toContain('2 answers')
    expect(w.find('[role="meter"]').attributes('data-tip')).toBe('First attempts')
  })
  it('signed gauge shows points of change', () => {
    const w = mount(LearningGauge, { props: { ind: { key: 'weekly_improvement', value: -0.12, n: 8, basis: '' }, label: 'Weekly', signed: true } })
    expect(w.find('[role="meter"]').attributes('aria-valuetext')).toContain('-12 points')
  })
})

describe('activity log and orb state', () => {
  it('reflects real calls only: running, then the result, then idle', async () => {
    vi.useFakeTimers()
    activity.list.length = 0
    expect(orbState.value).toBe('idle')
    const e = begin('Load', { reason: 'test' })
    expect(orbState.value).toBe('processing')
    step(e, 'tests running', 'executing')
    expect(orbState.value).toBe('executing')
    finish(e, true)
    expect(orbState.value).toBe('completed')
    vi.advanceTimersByTime(2000)
    expect(orbState.value).toBe('idle')
    await expect(track('Fail', 'test', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(activity.list[0].state).toBe('error')
    expect(activity.list[0].error).toBe('boom')
    expect(activity.list[0].ai).toBe(false)
    expect(orbState.value).toBe('error')
    vi.useRealTimers()
  })
})

describe('review intervals', () => {
  it('accepts increasing whole days only', () => {
    expect(parseIntervals('1, 3, 7, 14, 30, 60')).toEqual([1, 3, 7, 14, 30, 60])
    expect(parseIntervals('2 5')).toEqual([2, 5])
    for (const bad of ['', '3, 2', '1, 1', '0, 2', '1.5', '400', 'a, b']) expect(parseIntervals(bad), bad).toBeNull()
  })
})

describe('Thinking Orbs integration', () => {
  it('imports only the framework-free engine, never the React component', () => {
    const offenders = files(src).filter((f) => /from ['"]thinking-orbs['"]/.test(readFileSync(f, 'utf8')) || /from ['"]react['"]/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
    expect(readFileSync(resolve(src, 'components/ui/ThinkingOrb.vue'), 'utf8')).toContain("from 'thinking-orbs/engine'")
  })
  it('maps every Astra activity state onto a library motion', () => {
    const code = readFileSync(resolve(src, 'components/ui/ThinkingOrb.vue'), 'utf8')
    for (const s of ['idle', 'listening', 'understanding', 'processing', 'searching', 'explaining', 'speaking', 'executing', 'evaluating', 'waiting', 'retrying', 'completed', 'error']) expect(code).toMatch(new RegExp(`\\n  ${s}: \\{ m: '`))
  })
})

describe('Learning API', () => {
  it('says the server needs an update instead of faking data', async () => {
    setActivePinia(createPinia())
    vi.resetModules()
    vi.doMock('@/api/client', () => ({
      aureon: { GET: async () => ({ error: { detail: 'Not Found' }, response: new Response(null, { status: 404 }) }) },
      errorMessage: () => ({ message: 'x', code: null }),
      useMockAdapters: () => false,
    }))
    const { learningApi, learningServer, NEEDS_LEARNING } = await import('../api')
    await expect(learningApi.progress()).rejects.toThrow(NEEDS_LEARNING)
    expect(learningServer.missing).toBe(true)
    vi.doUnmock('@/api/client')
  })
})
