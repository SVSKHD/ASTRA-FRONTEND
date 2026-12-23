/**
 * Aureon runtime API (/api/v1/runtime, Phase 3) — HAND-TYPED request/response shapes.
 *
 * TODO(phase3-openapi): the backend for this API (PHASE_3_CONTRACTS.md section 8, workstream F)
 * is not in src/api/openapi.json yet. When it is, run `npm run api:gen` and replace every type in
 * this file with the generated `Schemas[...]` / `paths[...]` entries (and delete `RuntimePaths`;
 * src/services/runtime.ts then calls the shared `aureon` client directly). Nothing outside this
 * file declares a runtime shape, so the swap touches this file and the one cast in runtime.ts.
 *
 * Rule from the contract: an unmeasured number is `null` and is shown as "unknown", never 0.
 */
import type { Schemas } from '@/api/client'

// --- vocabularies (app/orchestrator/tasks.py) -------------------------------------------------

export type RuntimeRunStatus = 'queued' | 'running' | 'awaiting_approval' | 'succeeded' | 'failed' | 'cancelled'
export type RuntimeStepStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'uncertain'
export type RuntimeEngine = 'sequential' | 'graph'
export type TriggerRule = 'all_success' | 'none_failed' | 'all_done'
/** inproc < runc_hardened < runsc (section 4); `string` keeps an unknown future value visible */
export type Isolation = 'inproc' | 'runc_hardened' | 'runsc' | (string & {})
export type ResourceSource = 'rusage' | 'cgroup' | 'unknown' | (string & {})
/** condition_false | upstream_failed | upstream_skipped | condition_error (section 6.2/6.1) */
export type SkipReason = 'condition_false' | 'upstream_failed' | 'upstream_skipped' | 'condition_error' | (string & {})

/** Condition AST (section 6.1), display only. */
export type ConditionNode =
  | null
  | boolean
  | number
  | string
  | { op: string; args: ConditionNode[] }
  | { ref: string }
  | { input: string }

/** Section 8 does not fix the shape of an artifact reference; both forms are rendered. */
export type ArtifactRef = string | { [key: string]: unknown }

// --- responses --------------------------------------------------------------------------------

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

export interface RuntimeRunSummary {
  id: string
  workflow_id: string | null
  workflow_version: number | null
  title: string
  status: RuntimeRunStatus
  paused: boolean
  cancel_requested: boolean
  engine: RuntimeEngine
  /** null: not recorded */
  python_only: boolean | null
  created_at: string
  finished_at: string | null
  /** step count by step status */
  step_counts: Partial<Record<RuntimeStepStatus, number>> & { [status: string]: number | undefined }
  ai_calls: number | null
  ai_tokens: number | null
}

export interface RuntimeStep {
  // identity
  id: string
  key: string
  name: string
  status: RuntimeStepStatus
  skip_reason: SkipReason | null
  /** foreach parent's key for an expanded iteration step */
  parent_key: string | null
  iteration_index: number | null
  // graph
  depends_on: string[]
  trigger_rule: TriggerRule | null
  condition: ConditionNode | null
  // plugin
  plugin_id: string | null
  plugin_version: string | null
  // execution
  isolation: Isolation | null
  python_only: boolean | null
  attempt: number | null
  max_attempts: number | null
  error_code: string | null
  execution_id: string | null
  approval_request_id: string | null
  artifact_refs: ArtifactRef[] | null
  // timing
  ready_at: string | null
  started_at: string | null
  finished_at: string | null
  // resources
  queue_ms: number | null
  duration_ms: number | null
  cpu_ms: number | null
  peak_memory_bytes: number | null
  resource_source: ResourceSource | null
  checkpoint_seq: number | null
}

export interface RuntimeEdge {
  from: string
  to: string
}

/** Budget keys follow the workflow definition (max_steps, max_cpu_seconds, …); values may be null. */
export type RuntimeBudget = { [key: string]: number | null | undefined }

export interface RuntimeRunDetail extends RuntimeRunSummary {
  budget: RuntimeBudget | null
  budget_used: RuntimeBudget | null
  steps: RuntimeStep[]
  edges: RuntimeEdge[]
  correlation_id: string | null
}

/** The durable trace event the observatory already serves (orch.task_events). */
export type RuntimeTraceEvent = Schemas['TraceEventOut']

export interface RuntimeEventsPage {
  items: RuntimeTraceEvent[]
  /** the highest event id returned (or the cursor sent, when nothing is new) */
  last_id: number | null
}

export interface RuntimeGraphNode {
  key: string
  [field: string]: unknown
}

export interface RuntimeGraph {
  nodes: RuntimeGraphNode[]
  edges: RuntimeEdge[]
  /** topological levels of step keys */
  levels: string[][]
  plan_sha256: string | null
}

// --- requests ---------------------------------------------------------------------------------

export interface RuntimeRunsQuery {
  workflow_id?: string
  status?: RuntimeRunStatus
  /** at most 100 */
  limit?: number
  offset?: number
}
export interface RuntimeEventsQuery {
  after_id?: number
  /** at most 500 */
  limit?: number
}
export interface RuntimeControlIn {
  reason?: string
}
export interface RuntimeRetryIn {
  step_keys?: string[]
}
export type ReconcileDecision = 'done' | 'not_done'
export interface RuntimeReconcileIn {
  decision: ReconcileDecision
  note?: string
}

// --- openapi-fetch path map (same shape openapi-typescript generates) ---------------------------

type Json<T> = { content: { 'application/json': T } }
type Err = { content: { 'application/json': unknown } }
type Resp<T> = { 200: Json<T>; default: Err }
type IdemHeader = { 'Idempotency-Key': string }
type Control<B> = {
  parameters: { query?: never; header: IdemHeader; path: { run_id: string }; cookie?: never }
  requestBody?: Json<B>
  responses: Resp<RuntimeRunDetail>
}

export interface RuntimePaths {
  '/api/v1/runtime/runs': {
    get: { parameters: { query?: RuntimeRunsQuery; header?: never; path?: never; cookie?: never }; requestBody?: never; responses: Resp<Page<RuntimeRunSummary>> }
  }
  '/api/v1/runtime/runs/{run_id}': {
    get: { parameters: { query?: never; header?: never; path: { run_id: string }; cookie?: never }; requestBody?: never; responses: Resp<RuntimeRunDetail> }
  }
  '/api/v1/runtime/runs/{run_id}/events': {
    get: { parameters: { query?: RuntimeEventsQuery; header?: never; path: { run_id: string }; cookie?: never }; requestBody?: never; responses: Resp<RuntimeEventsPage> }
  }
  '/api/v1/runtime/runs/{run_id}/pause': { post: Control<RuntimeControlIn> }
  '/api/v1/runtime/runs/{run_id}/resume': { post: Control<RuntimeControlIn> }
  '/api/v1/runtime/runs/{run_id}/cancel': { post: Control<RuntimeControlIn> }
  '/api/v1/runtime/runs/{run_id}/retry': { post: Control<RuntimeRetryIn> }
  '/api/v1/runtime/runs/{run_id}/steps/{step_id}/reconcile': {
    post: {
      parameters: { query?: never; header: IdemHeader; path: { run_id: string; step_id: string }; cookie?: never }
      requestBody: Json<RuntimeReconcileIn>
      responses: Resp<RuntimeRunDetail>
    }
  }
  '/api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph': {
    get: {
      parameters: { query?: never; header?: never; path: { workflow_id: string; version: number }; cookie?: never }
      requestBody?: never
      responses: Resp<RuntimeGraph>
    }
  }
}
