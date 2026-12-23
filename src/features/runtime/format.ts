/**
 * Pure display rules for the runtime workspace. Every value shown comes from an Aureon response;
 * a missing or null number reads "unknown" (never 0, never a placeholder).
 */
import type { RuntimeBudget, RuntimeRunStatus, RuntimeRunSummary, RuntimeStep, RuntimeStepStatus } from '@/services/runtime.types'

export const UNKNOWN = 'unknown'

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

export const fmtInt = (n: number | null | undefined) => (isNum(n) ? Math.round(n).toLocaleString('en-US') : UNKNOWN)

/** 850 ms · 12.4 s · 3 min 05 s */
export function fmtMs(n: number | null | undefined): string {
  if (!isNum(n)) return UNKNOWN
  if (n < 1000) return `${Math.round(n)} ms`
  if (n < 60_000) return `${(n / 1000).toFixed(n < 10_000 ? 2 : 1)} s`
  const m = Math.floor(n / 60_000)
  const s = Math.round((n % 60_000) / 1000)
  return `${m} min ${String(s).padStart(2, '0')} s`
}

export function fmtBytes(n: number | null | undefined): string {
  if (!isNum(n)) return UNKNOWN
  if (n < 1024) return `${Math.round(n)} B`
  const u = ['KiB', 'MiB', 'GiB', 'TiB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u[i]}`
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return UNKNOWN
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return UNKNOWN
  return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export const textOr = (s: string | null | undefined) => (s == null || s === '' ? UNKNOWN : s)

// --- statuses ---------------------------------------------------------------------------------

export const TERMINAL_RUN: ReadonlySet<string> = new Set<RuntimeRunStatus>(['succeeded', 'failed', 'cancelled'])
export const TERMINAL_STEP: ReadonlySet<string> = new Set<RuntimeStepStatus>(['succeeded', 'failed', 'skipped', 'cancelled'])
export const isTerminalRun = (r: Pick<RuntimeRunSummary, 'status'>) => TERMINAL_RUN.has(r.status)

export const RUN_STATUSES: RuntimeRunStatus[] = ['queued', 'running', 'awaiting_approval', 'succeeded', 'failed', 'cancelled']

interface StatusMeta {
  l: string
  i: string
  c: string
}
const STATUS: Record<string, StatusMeta> = {
  queued: { l: 'Queued', i: 'schedule', c: 'var(--text2)' },
  pending: { l: 'Pending', i: 'hourglass_empty', c: 'var(--text2)' },
  running: { l: 'Running', i: 'progress_activity', c: 'var(--accent)' },
  awaiting_approval: { l: 'Awaiting approval', i: 'approval', c: 'var(--warn)' },
  succeeded: { l: 'Succeeded', i: 'check_circle', c: 'var(--ok)' },
  failed: { l: 'Failed', i: 'error', c: 'var(--bad)' },
  skipped: { l: 'Skipped', i: 'redo', c: 'var(--text3)' },
  cancelled: { l: 'Cancelled', i: 'block', c: 'var(--text3)' },
  uncertain: { l: 'Uncertain', i: 'help', c: 'var(--warn)' },
}
/** A status Aureon sends that this build doesn't know is shown verbatim, never guessed. */
export const statusMeta = (s: string): StatusMeta => STATUS[s] ?? { l: s, i: 'radio_button_unchecked', c: 'var(--text3)' }

/** The run's displayed state: the stored status plus Aureon's paused / cancel_requested flags. */
export function runStateLabel(r: Pick<RuntimeRunSummary, 'status' | 'paused' | 'cancel_requested'>): string {
  const base = statusMeta(r.status).l
  if (isTerminalRun(r)) return base
  if (r.cancel_requested) return `${base} · cancelling`
  if (r.paused) return `${base} · paused`
  return base
}

const SKIP: Record<string, string> = {
  condition_false: 'Condition was false',
  upstream_failed: 'An upstream step failed',
  upstream_skipped: 'An upstream step was skipped',
  condition_error: 'Condition could not be evaluated (treated as false)',
}
export const skipText = (r: string | null | undefined) => (r ? SKIP[r] ?? r : null)

// --- python-only / AI -------------------------------------------------------------------------

export type AiKind = 'python-only' | 'ai-assisted' | 'unknown'

/**
 * From Aureon's `python_only` and `ai_calls` only. python_only=true with ai_calls>0 would be a
 * violation and is shown as AI-assisted (the calls happened); null python_only is unknown.
 */
export function aiIndicator(x: { python_only: boolean | null; ai_calls?: number | null }): { kind: AiKind; label: string; calls: string } {
  const calls = x.ai_calls === undefined ? UNKNOWN : fmtInt(x.ai_calls)
  if (isNum(x.ai_calls) && x.ai_calls > 0) return { kind: 'ai-assisted', label: 'AI-assisted', calls }
  if (x.python_only === true) return { kind: 'python-only', label: 'Python only', calls }
  if (x.python_only === false) return { kind: 'ai-assisted', label: 'AI-assisted', calls }
  return { kind: 'unknown', label: 'AI use not recorded', calls }
}

// --- budget ---------------------------------------------------------------------------------

export interface BudgetRow {
  label: string
  used: string
  limit: string
}

/**
 * `budget` (limits that were set) and `budget_used` (the engine's counters) have different keys,
 * so they are paired explicitly. `max_wall_seconds` has no counter and is not shown (nothing is
 * derived). A pair with neither side reported is left out; a limit Aureon didn't send is "no
 * limit" (the budget lists only the limits that were set), a counter it didn't send is "unknown".
 */
const BUDGET_PAIRS: { label: string; used: string; limit: string; scale: number; fmt: (n: number | null) => string }[] = [
  { label: 'Steps', used: 'steps', limit: 'max_steps', scale: 1, fmt: fmtInt },
  { label: 'CPU time', used: 'cpu_ms', limit: 'max_cpu_seconds', scale: 1000, fmt: fmtMs },
  { label: 'AI calls', used: 'ai_calls', limit: 'max_ai_calls', scale: 1, fmt: fmtInt },
]
const numAt = (o: RuntimeBudget | null | undefined, k: string): number | null => {
  const v = o?.[k]
  return isNum(v) ? v : null
}
export function budgetRows(budget: RuntimeBudget | null | undefined, used: RuntimeBudget | null | undefined): BudgetRow[] {
  const rows: BudgetRow[] = []
  for (const p of BUDGET_PAIRS) {
    const u = numAt(used, p.used)
    const l = numAt(budget, p.limit)
    if (u == null && l == null) continue
    rows.push({ label: p.label, used: p.fmt(u), limit: l != null ? p.fmt(l * p.scale) : budget ? 'no limit' : UNKNOWN })
  }
  return rows
}

// --- controls ---------------------------------------------------------------------------------

export interface Controls {
  pause: boolean
  resume: boolean
  cancel: boolean
  retry: boolean
  /** top-level steps a retry may name (failed, uncertain or cancelled) */
  retryable: RuntimeStep[]
  /** a sequential (legacy) run: Aureon offers pause, resume and cancel only */
  sequential: boolean
}

const RETRYABLE_STEP: ReadonlySet<string> = new Set<RuntimeStepStatus>(['failed', 'uncertain', 'cancelled'])
const RETRYABLE_RUN: ReadonlySet<string> = new Set<RuntimeRunStatus>(['failed', 'cancelled'])

/**
 * Which controls a run offers, following Aureon's rules (phase3-notes/api.md); Aureon decides in
 * the end and a refusal comes back as a 409 that is shown. Retry: a failed or cancelled graph run
 * with at least one failed, uncertain or cancelled top-level step. Sequential runs never retry.
 */
export function controlsFor(r: Pick<RuntimeRunSummary, 'status' | 'paused' | 'cancel_requested' | 'engine'> & { steps?: RuntimeStep[] }): Controls {
  const term = isTerminalRun(r)
  const live = !term && !r.cancel_requested
  const sequential = r.engine === 'sequential'
  const retryable = sequential ? [] : (r.steps ?? []).filter((s) => !s.parent_key && RETRYABLE_STEP.has(s.status))
  return {
    pause: live && !r.paused,
    resume: live && r.paused,
    cancel: live,
    retry: !sequential && RETRYABLE_RUN.has(r.status) && retryable.length > 0,
    retryable,
    sequential,
  }
}

/** Reconcile is admin-only, graph runs only, and only for a step whose outcome is unknown. */
export const canReconcile = (s: Pick<RuntimeStep, 'status'>, isAdmin: boolean, engine: RuntimeRunSummary['engine'] = 'graph') =>
  isAdmin && engine === 'graph' && s.status === 'uncertain'
