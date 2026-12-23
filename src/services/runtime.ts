import { ApiError, aureon, must, useMockAdapters } from '@/api/client'
import { notConnected } from './plugins'
import type {
  ReconcileDecision,
  RuntimeEventsPage,
  RuntimeEventsQuery,
  RuntimeGraph,
  RuntimeRunDetail,
  RuntimeRunsPage,
  RuntimeRunsQuery,
} from './runtime.types'

export type * from './runtime.types'

/**
 * Aureon runtime (/api/v1/runtime, Phase 3 contracts section 8): graph workflow runs, their
 * steps, live trace events and operator controls. Owner-scoped (an admin sees all). Reads are
 * plain GETs; every control is a POST that carries CSRF (added by the shared client's middleware)
 * and an Idempotency-Key.
 *
 * One user action = one key, as in workflows.ts: `prepare*` mints the key when the user acts, and
 * re-sending that same action (a timeout, a 5xx) reuses it, so Aureon applies it at most once.
 * When Aureon has already applied it, it answers 200 with `Idempotent-Replayed: true` and the run
 * as it is now; that is a success (`replayed: true`), not a second action.
 *
 * A refused control is 409 with `detail.code` (task_finished, not_retryable, not_uncertain,
 * sequential_run, idempotency_conflict), 403 `admin_required` for a non-admin reconcile, 422
 * `unknown_step_key`; controls rethrow those with the plain-language text from
 * `runtimeErrorText`, keeping the status and code.
 *
 * Mock mode has no runtime: reads answer null ("not connected") and controls refuse.
 */

export type ControlAction = 'pause' | 'resume' | 'cancel'

export interface ControlResult {
  /** the run as Aureon has it after the control */
  run: RuntimeRunDetail
  /** Aureon had already applied this exact request (same key): nothing was done again */
  replayed: boolean
}

export interface PreparedControl {
  /** the Idempotency-Key for this user action; reused by every send() */
  readonly idempotencyKey: string
  send(): Promise<ControlResult>
}

export interface RuntimeService {
  /** GET /api/v1/runtime/runs (limit ≤ 100) */
  runs(query?: RuntimeRunsQuery, signal?: AbortSignal): Promise<RuntimeRunsPage | null>
  /** GET /api/v1/runtime/runs/{run_id}: run + steps + edges */
  run(runId: string, signal?: AbortSignal): Promise<RuntimeRunDetail | null>
  /** GET /api/v1/runtime/runs/{run_id}/events?after_id= (limit ≤ 500): incremental trace */
  events(runId: string, query?: RuntimeEventsQuery, signal?: AbortSignal): Promise<RuntimeEventsPage | null>
  /** GET /api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph */
  graph(workflowId: string, version: number, signal?: AbortSignal): Promise<RuntimeGraph | null>
  /** POST …/pause · …/resume · …/cancel with {reason?} */
  prepareControl(runId: string, action: ControlAction, reason?: string): PreparedControl
  /**
   * POST …/retry with {step_keys?, paused}: step_keys omitted = every failed and cancelled step.
   * `paused` is always sent: the retried run's pause state is chosen, never inherited.
   */
  prepareRetry(runId: string, stepKeys?: string[], paused?: boolean): PreparedControl
  /** POST …/steps/{step_id}/reconcile (admin) */
  prepareReconcile(runId: string, stepId: string, decision: ReconcileDecision, note?: string): PreparedControl
}

/** A fresh Idempotency-Key (Aureon accepts 8–128 chars). Never derived from data or reused across actions. */
export const newRuntimeKey = (): string => `astra-rt-${crypto.randomUUID()}`

const MAX_RUNS = 100
const MAX_EVENTS = 500
const clamp = (n: number | undefined, max: number) => (n == null ? n : Math.max(1, Math.min(max, Math.floor(n))))

const reason = (r?: string) => {
  const t = r?.trim()
  return t ? { reason: t } : {}
}

/** What Aureon's refusal codes mean to the person who pressed the button. */
const ERROR_TEXT: Record<string, string> = {
  task_finished: 'This run has already finished, so it can no longer be paused, resumed or cancelled.',
  not_retryable: 'Only a failed or cancelled run can be retried, and only its failed, cancelled or uncertain steps.',
  not_uncertain: 'This step is no longer uncertain, so there is nothing to reconcile.',
  sequential_run: 'This is a sequential (legacy) run: it can be paused, resumed or cancelled, but not retried or reconciled.',
  idempotency_conflict: 'Aureon has already seen this action key on a different request. Dismiss this and start the action again.',
  admin_required: 'Only an admin can reconcile a step.',
  unknown_step_key: 'This run has no step with that key. Reopen the run and choose again.',
}
/** Plain-language text for a runtime refusal code, or null for a code this build doesn't know. */
export const runtimeErrorText = (code: string | undefined): string | null => (code ? ERROR_TEXT[code] ?? null : null)

type Answer = { data?: RuntimeRunDetail; error?: unknown; response: Response }

async function control(call: () => Promise<Answer>): Promise<ControlResult> {
  const r = await call()
  try {
    return { run: must(r), replayed: r.response.headers.get('Idempotent-Replayed') === 'true' }
  } catch (e) {
    const text = e instanceof ApiError ? runtimeErrorText(e.code) : null
    if (!text || !(e instanceof ApiError)) throw e
    throw new ApiError(e.status, text, e.code, e.retryAfter)
  }
}

const prepared = (call: (key: string) => Promise<Answer>): PreparedControl => {
  const idempotencyKey = newRuntimeKey()
  return { idempotencyKey, send: () => control(() => call(idempotencyKey)) }
}

const CONTROL_PATH = {
  pause: '/api/v1/runtime/runs/{run_id}/pause',
  resume: '/api/v1/runtime/runs/{run_id}/resume',
  cancel: '/api/v1/runtime/runs/{run_id}/cancel',
} as const

const live: RuntimeService = {
  runs: async (query, signal) =>
    must(await aureon.GET('/api/v1/runtime/runs', { params: { query: query && { ...query, limit: clamp(query.limit, MAX_RUNS) } }, signal })),
  run: async (runId, signal) => must(await aureon.GET('/api/v1/runtime/runs/{run_id}', { params: { path: { run_id: runId } }, signal })),
  events: async (runId, query, signal) =>
    must(
      await aureon.GET('/api/v1/runtime/runs/{run_id}/events', {
        params: { path: { run_id: runId }, query: query && { ...query, limit: clamp(query.limit, MAX_EVENTS) } },
        signal,
      }),
    ),
  graph: async (workflowId, version, signal) =>
    must(
      await aureon.GET('/api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph', {
        params: { path: { workflow_id: workflowId, version } },
        signal,
      }),
    ),
  prepareControl: (runId, action, r) =>
    prepared((key) => aureon.POST(CONTROL_PATH[action], { params: { path: { run_id: runId }, header: { 'Idempotency-Key': key } }, body: reason(r) })),
  prepareRetry: (runId, stepKeys, paused = false) =>
    prepared((key) =>
      aureon.POST('/api/v1/runtime/runs/{run_id}/retry', {
        params: { path: { run_id: runId }, header: { 'Idempotency-Key': key } },
        body: stepKeys && stepKeys.length ? { step_keys: [...stepKeys], paused } : { paused },
      }),
    ),
  prepareReconcile: (runId, stepId, decision, note) =>
    prepared((key) =>
      aureon.POST('/api/v1/runtime/runs/{run_id}/steps/{step_id}/reconcile', {
        params: { path: { run_id: runId, step_id: stepId }, header: { 'Idempotency-Key': key } },
        body: note?.trim() ? { decision, note: note.trim() } : { decision },
      }),
    ),
}

const none = async () => null
const refuse = (): PreparedControl => ({
  idempotencyKey: newRuntimeKey(),
  send: async () => {
    throw notConnected()
  },
})
const mock: RuntimeService = {
  runs: none,
  run: none,
  events: none,
  graph: none,
  prepareControl: refuse,
  prepareRetry: refuse,
  prepareReconcile: refuse,
}

export const runtimeService: RuntimeService = useMockAdapters() ? mock : live
