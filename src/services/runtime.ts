import type { Client } from 'openapi-fetch'
import { aureon, must, useMockAdapters } from '@/api/client'
import { notConnected } from './plugins'
import type {
  Page,
  ReconcileDecision,
  RuntimeEventsPage,
  RuntimeEventsQuery,
  RuntimeGraph,
  RuntimePaths,
  RuntimeRunDetail,
  RuntimeRunSummary,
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
 *
 * Mock mode has no runtime: reads answer null ("not connected") and controls refuse.
 */

// TODO(phase3-openapi): once schema.d.ts has /api/v1/runtime, drop this cast and use `aureon`.
// It is the same client instance: same fetch, CSRF and 401 middleware, session abort.
const rt = aureon as unknown as Client<RuntimePaths>

export type ControlAction = 'pause' | 'resume' | 'cancel'

export interface PreparedControl {
  /** the Idempotency-Key for this user action; reused by every send() */
  readonly idempotencyKey: string
  send(): Promise<RuntimeRunDetail>
}

export interface RuntimeService {
  /** GET /api/v1/runtime/runs (limit ≤ 100) */
  runs(query?: RuntimeRunsQuery, signal?: AbortSignal): Promise<Page<RuntimeRunSummary> | null>
  /** GET /api/v1/runtime/runs/{run_id}: run + steps + edges */
  run(runId: string, signal?: AbortSignal): Promise<RuntimeRunDetail | null>
  /** GET /api/v1/runtime/runs/{run_id}/events?after_id= (limit ≤ 500): incremental trace */
  events(runId: string, query?: RuntimeEventsQuery, signal?: AbortSignal): Promise<RuntimeEventsPage | null>
  /** GET /api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph */
  graph(workflowId: string, version: number, signal?: AbortSignal): Promise<RuntimeGraph | null>
  /** POST …/pause · …/resume · …/cancel with {reason?} */
  prepareControl(runId: string, action: ControlAction, reason?: string): PreparedControl
  /** POST …/retry with {step_keys?}: omitted = every failed and uncertain step */
  prepareRetry(runId: string, stepKeys?: string[]): PreparedControl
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

const prepared = (call: (key: string) => Promise<RuntimeRunDetail>): PreparedControl => {
  const idempotencyKey = newRuntimeKey()
  return { idempotencyKey, send: () => call(idempotencyKey) }
}

const CONTROL_PATH = {
  pause: '/api/v1/runtime/runs/{run_id}/pause',
  resume: '/api/v1/runtime/runs/{run_id}/resume',
  cancel: '/api/v1/runtime/runs/{run_id}/cancel',
} as const

const live: RuntimeService = {
  runs: async (query, signal) =>
    must(await rt.GET('/api/v1/runtime/runs', { params: { query: query && { ...query, limit: clamp(query.limit, MAX_RUNS) } }, signal })),
  run: async (runId, signal) => must(await rt.GET('/api/v1/runtime/runs/{run_id}', { params: { path: { run_id: runId } }, signal })),
  events: async (runId, query, signal) =>
    must(
      await rt.GET('/api/v1/runtime/runs/{run_id}/events', {
        params: { path: { run_id: runId }, query: query && { ...query, limit: clamp(query.limit, MAX_EVENTS) } },
        signal,
      }),
    ),
  graph: async (workflowId, version, signal) =>
    must(
      await rt.GET('/api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph', {
        params: { path: { workflow_id: workflowId, version } },
        signal,
      }),
    ),
  prepareControl: (runId, action, r) =>
    prepared(async (key) =>
      must(await rt.POST(CONTROL_PATH[action], { params: { path: { run_id: runId }, header: { 'Idempotency-Key': key } }, body: reason(r) })),
    ),
  prepareRetry: (runId, stepKeys) =>
    prepared(async (key) =>
      must(
        await rt.POST('/api/v1/runtime/runs/{run_id}/retry', {
          params: { path: { run_id: runId }, header: { 'Idempotency-Key': key } },
          body: stepKeys && stepKeys.length ? { step_keys: [...stepKeys] } : {},
        }),
      ),
    ),
  prepareReconcile: (runId, stepId, decision, note) =>
    prepared(async (key) =>
      must(
        await rt.POST('/api/v1/runtime/runs/{run_id}/steps/{step_id}/reconcile', {
          params: { path: { run_id: runId, step_id: stepId }, header: { 'Idempotency-Key': key } },
          body: note?.trim() ? { decision, note: note.trim() } : { decision },
        }),
      ),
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
