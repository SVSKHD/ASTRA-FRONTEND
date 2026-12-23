/**
 * Aureon runtime API (/api/v1/runtime, Phase 3 contracts section 8): request and response shapes.
 *
 * Every type here is an alias of the generated OpenAPI types (src/api/openapi.json →
 * `npm run api:gen` → src/api/schema.d.ts). Nothing is hand-typed: when Aureon changes a field,
 * regenerate and let vue-tsc point at every place that reads it.
 *
 * Facts about the values that the schema can't express (workstream F, phase3-notes/api.md):
 * - An unmeasured number is `null` and is shown as "unknown", never 0.
 * - `ai_calls` is always an integer (no rows = a measured 0); `ai_tokens` may be null.
 * - `python_only`, `budget` and `budget_used` are null for sequential runs.
 * - `budget` holds only the limits that were set (`max_steps`, `max_cpu_seconds`,
 *   `max_wall_seconds`, `max_ai_calls`); `budget_used` holds the engine's counters (`steps`,
 *   `cpu_ms`, `ai_calls`). The keys differ; format.ts › budgetRows pairs them.
 * - `artifact_refs` are opaque ids (`artifact:<uuid>`), not links.
 * - Sequential runs have step keys "1", "2", … and chain edges.
 */
import type { paths, Schemas } from '@/api/client'

// --- responses --------------------------------------------------------------------------------

export type RuntimeRunSummary = Schemas['RuntimeRunSummary']
export type RuntimeRunsPage = Schemas['Page_RuntimeRunSummary_']
export type RuntimeRunDetail = Schemas['RuntimeRunDetail']
export type RuntimeStep = Schemas['RuntimeStep']
export type RuntimeEdge = Schemas['RuntimeEdge']
export type RuntimeSideEffect = Schemas['RuntimeSideEffect']
/** `last_id` is the last id returned, or the `after_id` sent on an empty page; null only when no
 * `after_id` was sent and the run has no event. */
export type RuntimeEventsPage = Schemas['RuntimeEventsPage']
/** The durable trace event the observatory already serves (orch.task_events). */
export type RuntimeTraceEvent = Schemas['TraceEventOut']
export type RuntimeGraph = Schemas['RuntimeGraph']
export type RuntimeGraphNode = Schemas['RuntimeGraphNode']

// --- vocabularies -----------------------------------------------------------------------------

export type RuntimeRunStatus = RuntimeRunSummary['status']
export type RuntimeStepStatus = RuntimeStep['status']
export type RuntimeEngine = RuntimeRunSummary['engine']
export type TriggerRule = NonNullable<RuntimeStep['trigger_rule']>
/** Aureon sends `budget` / `budget_used` as free-form objects; read them through budgetRows. */
export type RuntimeBudget = NonNullable<RuntimeRunDetail['budget']>

// --- requests ---------------------------------------------------------------------------------

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } } ? NonNullable<Q> : never

/** `limit` 1..100 (default 20) */
export type RuntimeRunsQuery = Query<'/api/v1/runtime/runs'>
/** `limit` 1..500 (default 200) */
export type RuntimeEventsQuery = Query<'/api/v1/runtime/runs/{run_id}/events'>
export type RuntimeControlIn = Schemas['RuntimeControlIn']
export type RuntimeRetryIn = Schemas['RuntimeRetryIn']
export type RuntimeReconcileIn = Schemas['RuntimeReconcileIn']
export type ReconcileDecision = RuntimeReconcileIn['decision']
