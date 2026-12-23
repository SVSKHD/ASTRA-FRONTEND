/** Display rules: null is "unknown" (never 0), indicators come only from backend fields, controls by status. */
import type { RuntimeStep } from '@/services/runtime.types'
import { aiIndicator, artifactView, canReconcile, controlsFor, fmtBytes, fmtInt, fmtMs, fmtTime, runStateLabel, skipText, statusMeta, textOr } from '../format'

const s = (status: RuntimeStep['status'], key = status) => ({ key, status }) as RuntimeStep
const run = (status: string, o: { paused?: boolean; cancel_requested?: boolean; steps?: RuntimeStep[] } = {}) =>
  ({ status, paused: false, cancel_requested: false, ...o }) as Parameters<typeof controlsFor>[0]

describe('unknown is never zero', () => {
  it.each([null, undefined, Number.NaN])('%s → unknown', (v) => {
    expect(fmtInt(v as number | null)).toBe('unknown')
    expect(fmtMs(v as number | null)).toBe('unknown')
    expect(fmtBytes(v as number | null)).toBe('unknown')
  })
  it('a measured 0 is 0', () => {
    expect(fmtInt(0)).toBe('0')
    expect(fmtMs(0)).toBe('0 ms')
    expect(fmtBytes(0)).toBe('0 B')
  })
  it('formats durations and sizes', () => {
    expect(fmtMs(850)).toBe('850 ms')
    expect(fmtMs(1234)).toBe('1.23 s')
    expect(fmtMs(125_000)).toBe('2 min 05 s')
    expect(fmtBytes(64 * 1024 * 1024)).toBe('64 MiB')
    expect(fmtBytes(1536)).toBe('1.5 KiB')
  })
  it('missing text and times are unknown', () => {
    expect(textOr(null)).toBe('unknown')
    expect(textOr('')).toBe('unknown')
    expect(fmtTime(null)).toBe('unknown')
    expect(fmtTime('not a date')).toBe('unknown')
  })
})

describe('statuses', () => {
  it('unknown statuses are shown verbatim', () => {
    expect(statusMeta('succeeded').l).toBe('Succeeded')
    expect(statusMeta('brand_new').l).toBe('brand_new')
  })
  it('run state includes paused / cancelling while live only', () => {
    expect(runStateLabel(run('running', { paused: true }))).toBe('Running · paused')
    expect(runStateLabel(run('queued', { cancel_requested: true, paused: true }))).toBe('Queued · cancelling')
    expect(runStateLabel(run('cancelled', { cancel_requested: true }))).toBe('Cancelled')
  })
  it('skip reasons are explained; unknown ones shown as sent', () => {
    expect(skipText('upstream_failed')).toMatch(/upstream/)
    expect(skipText('mystery')).toBe('mystery')
    expect(skipText(null)).toBeNull()
  })
})

describe('python-only / AI indicator', () => {
  it('reads python_only and ai_calls only', () => {
    expect(aiIndicator({ python_only: true, ai_calls: 0 })).toEqual({ kind: 'python-only', label: 'Python only', calls: '0' })
    expect(aiIndicator({ python_only: false, ai_calls: 3 })).toMatchObject({ kind: 'ai-assisted', calls: '3' })
    expect(aiIndicator({ python_only: null, ai_calls: null })).toEqual({ kind: 'unknown', label: 'AI use not recorded', calls: 'unknown' })
    // calls that happened are never hidden behind a python_only flag
    expect(aiIndicator({ python_only: true, ai_calls: 1 }).kind).toBe('ai-assisted')
    expect(aiIndicator({ python_only: true }).calls).toBe('unknown')
  })
})

describe('controls by status', () => {
  it('running: pause and cancel; not resume or retry', () => {
    expect(controlsFor(run('running'))).toMatchObject({ pause: true, resume: false, cancel: true, retry: false })
  })
  it('paused: resume and cancel', () => {
    expect(controlsFor(run('running', { paused: true }))).toMatchObject({ pause: false, resume: true, cancel: true })
  })
  it('cancel requested: nothing more until it settles', () => {
    expect(controlsFor(run('running', { cancel_requested: true }))).toMatchObject({ pause: false, resume: false, cancel: false, retry: false })
  })
  it.each(['succeeded', 'cancelled'])('%s: nothing', (st) => {
    expect(controlsFor(run(st, { steps: [s('failed')] }))).toMatchObject({ pause: false, resume: false, cancel: false, retry: false })
  })
  it('failed with failed/uncertain steps: retry those only', () => {
    const c = controlsFor(run('failed', { steps: [s('succeeded'), s('failed'), s('uncertain'), s('skipped')] }))
    expect(c.retry).toBe(true)
    expect(c.cancel).toBe(false)
    expect(c.retryable.map((x) => x.status)).toEqual(['failed', 'uncertain'])
    expect(controlsFor(run('failed', { steps: [s('succeeded')] })).retry).toBe(false)
  })
  it('reconcile: admin and uncertain only', () => {
    expect(canReconcile(s('uncertain'), true)).toBe(true)
    expect(canReconcile(s('uncertain'), false)).toBe(false)
    expect(canReconcile(s('failed'), true)).toBe(false)
  })
})

describe('artifact refs', () => {
  it('links only same-origin relative paths', () => {
    expect(artifactView('/api/v1/plugins/artifacts/abc')).toEqual({ label: '/api/v1/plugins/artifacts/abc', href: '/api/v1/plugins/artifacts/abc' })
    expect(artifactView('sha256:abc').href).toBeNull()
    expect(artifactView({ sha256: 'abc', url: 'https://evil.example/x' })).toEqual({ label: 'abc', href: null })
    expect(artifactView({ name: 'report.json', href: '//evil.example' }).href).toBeNull()
    expect(artifactView({ name: 'report.json', href: '/api/x' })).toEqual({ label: 'report.json', href: '/api/x' })
  })
})
