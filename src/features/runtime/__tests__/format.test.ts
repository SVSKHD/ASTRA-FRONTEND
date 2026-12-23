/** Display rules: null is "unknown" (never 0), indicators come only from backend fields, controls by status. */
import type { RuntimeStep } from '@/services/runtime.types'
import { aiIndicator, budgetRows, canReconcile, controlsFor, fmtBytes, fmtInt, fmtMs, fmtTime, runStateLabel, skipText, statusMeta, textOr } from '../format'

const s = (status: RuntimeStep['status'], key: string = status, parent_key: string | null = null) => ({ key, status, parent_key }) as RuntimeStep
const run = (status: string, o: { paused?: boolean; cancel_requested?: boolean; steps?: RuntimeStep[]; engine?: 'graph' | 'sequential' } = {}) =>
  ({ status, paused: false, cancel_requested: false, engine: 'graph', ...o }) as Parameters<typeof controlsFor>[0]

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
  it('sequential runs (python_only null, ai_calls a measured 0): kind unknown, calls 0, never "Python only"', () => {
    expect(aiIndicator({ python_only: null, ai_calls: 0 })).toEqual({ kind: 'unknown', label: 'AI use not recorded', calls: '0' })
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
  it('succeeded: nothing', () => {
    expect(controlsFor(run('succeeded', { steps: [s('failed')] }))).toMatchObject({ pause: false, resume: false, cancel: false, retry: false })
  })
  it('failed: retry the failed, uncertain and cancelled top-level steps only', () => {
    const c = controlsFor(run('failed', { steps: [s('succeeded'), s('failed'), s('uncertain'), s('cancelled'), s('skipped'), s('failed', 'fan[0]', 'fan')] }))
    expect(c.retry).toBe(true)
    expect(c.cancel).toBe(false)
    expect(c.retryable.map((x) => x.key)).toEqual(['failed', 'uncertain', 'cancelled'])
    expect(controlsFor(run('failed', { steps: [s('succeeded')] })).retry).toBe(false)
  })
  it('cancelled graph run: retry is allowed (Aureon accepts it)', () => {
    const c = controlsFor(run('cancelled', { steps: [s('succeeded'), s('cancelled')] }))
    expect(c).toMatchObject({ pause: false, resume: false, cancel: false, retry: true, sequential: false })
    expect(c.retryable.map((x) => x.key)).toEqual(['cancelled'])
  })
  it('sequential runs: pause, resume and cancel only, never retry', () => {
    expect(controlsFor(run('running', { engine: 'sequential' }))).toMatchObject({ pause: true, cancel: true, retry: false, sequential: true })
    const c = controlsFor(run('failed', { engine: 'sequential', steps: [s('failed', '1'), s('failed', '2')] }))
    expect(c).toMatchObject({ retry: false, retryable: [], sequential: true })
  })
  it('reconcile: admin, graph run and uncertain only', () => {
    expect(canReconcile(s('uncertain'), true)).toBe(true)
    expect(canReconcile(s('uncertain'), true, 'graph')).toBe(true)
    expect(canReconcile(s('uncertain'), true, 'sequential')).toBe(false)
    expect(canReconcile(s('uncertain'), false)).toBe(false)
    expect(canReconcile(s('failed'), true)).toBe(false)
  })
})

describe('budget pairs used counters with their limits', () => {
  it('steps / max_steps, cpu_ms / max_cpu_seconds, ai_calls / max_ai_calls; no wall-time row', () => {
    const rows = budgetRows({ max_steps: 50, max_cpu_seconds: 30, max_wall_seconds: 600, max_ai_calls: 5 }, { steps: 7, cpu_ms: 1500, ai_calls: 0 })
    expect(rows).toEqual([
      { label: 'Steps', used: '7', limit: '50' },
      { label: 'CPU time', used: '1.50 s', limit: '30.0 s' },
      { label: 'AI calls', used: '0', limit: '5' },
    ])
  })
  it('a limit that was not set reads "no limit"; a missing counter reads unknown; a pair with neither is left out', () => {
    expect(budgetRows({ max_ai_calls: 2 }, { steps: 3 })).toEqual([
      { label: 'Steps', used: '3', limit: 'no limit' },
      { label: 'AI calls', used: 'unknown', limit: '2' },
    ])
    expect(budgetRows({ max_wall_seconds: 60 }, {})).toEqual([])
  })
  it('null budget and counters (sequential runs) give no rows; a null budget with counters reads unknown limits', () => {
    expect(budgetRows(null, null)).toEqual([])
    expect(budgetRows(undefined, undefined)).toEqual([])
    expect(budgetRows(null, { steps: 2 })).toEqual([{ label: 'Steps', used: '2', limit: 'unknown' }])
  })
  it('non-numeric values are not trusted as numbers', () => {
    expect(budgetRows({ max_steps: '10' }, { steps: null })).toEqual([])
  })
})
