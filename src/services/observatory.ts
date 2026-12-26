import { ApiError, aureon, must, useMockAdapters, type Schemas, type paths } from '@/api/client'

/**
 * Aureon observatory (/api/v1/observatory, Phase 2): durable traces of runs, plugin executions
 * and AI calls. Read-only. A user sees their own rows, an admin everyone's; anything else is a
 * 404 (Aureon does not reveal existence). Types come from the backend's OpenAPI schema.
 *
 * Mock mode has no observatory: every read answers null ("not connected").
 *
 * Phase 5 (Agent Observatory) adds: per-run operations (Python vs AI per step), the attention
 * list, grouped failures, AI recommendations and the per-workflow AI switch (PUT, admin only).
 * When this Aureon does not have one of those routes yet (404 without Aureon's own error code,
 * or 405), the call throws ApiError code `needs_update` with NEEDS_SERVER_UPDATE as its text.
 */
export type RunSummary = Schemas['RunSummaryOut']
export type RunPage = Schemas['Page_RunSummaryOut_']
export type RunDetail = Schemas['RunDetailOut']
export type RunStep = Schemas['RunStepOut']
export type TraceEvent = Schemas['TraceEventOut']
export type Trace = Schemas['TraceOut']
export type ExecutionSummary = Schemas['ExecutionSummaryOut']
export type ExecutionPage = Schemas['Page_ExecutionSummaryOut_']
export type ExecutionDetail = Schemas['ExecutionDetailOut']
export type AiCall = Schemas['AiCallOut']
export type AiCallPage = Schemas['Page_AiCallOut_']
export type AiTotals = Schemas['AiTotalsOut']
export type AiBreakdown = Schemas['AiBreakdownOut']
export type Analytics = Schemas['AnalyticsOut']
export type Estimate = Schemas['EstimateOut']
export type PluginUsage = Schemas['PluginUsageOut']
export type RuntimeStats = Schemas['RuntimeStatsOut']
export type RunOperations = Schemas['RunOperationsOut']
export type Operation = Schemas['OperationOut']
export type OperationKind = Operation['kind']
export type OperationCounts = Schemas['OperationCountsOut']
export type Attention = Schemas['AttentionOut']
export type AttentionReason = Attention['reason']
export type FailureGroup = Schemas['FailureGroupOut']
export type AiRecommendation = Schemas['AiRecommendationOut']
export type RecommendationRule = AiRecommendation['rule']
export type AiPolicy = Schemas['AiPolicyOut']
export type AiPolicyIn = Schemas['AiPolicyIn']
export type StorageStatus = Schemas['StoreStatusOut']
export type StorageAgentUsage = Schemas['AgentUsageOut']

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } } ? NonNullable<Q> : never
export type RunsQuery = Query<'/api/v1/observatory/runs'>
export type ExecutionsQuery = Query<'/api/v1/observatory/executions'>
export type AiCallsQuery = Query<'/api/v1/observatory/ai-calls'>
export type AnalyticsQuery = Query<'/api/v1/observatory/analytics'>
export type FailuresQuery = Query<'/api/v1/observatory/failures'>
export type RecommendationsQuery = Query<'/api/v1/observatory/recommendations'>

/** What a missing Phase 5 route says (the page shows it as "needs a server update"). */
export const NEEDS_SERVER_UPDATE = 'This needs a server update: this Aureon does not have the route yet.'
/** Plain text for Aureon's refusal codes on the AI switch. */
const POLICY_ERRORS: Record<string, string> = {
  admin_required: 'Only an admin can switch AI for a workflow.',
  workflow_not_found: 'Aureon has no workflow with this id.',
}
/** The route itself is absent: 405, or FastAPI's bare 404 (no Aureon detail.code, plain "Not Found"). */
export const routeMissing = (e: ApiError) => e.status === 405 || (e.status === 404 && !e.code && /^not found$/i.test(e.message.trim()))

async function phase5<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send()
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (routeMissing(e)) throw new ApiError(e.status, NEEDS_SERVER_UPDATE, 'needs_update')
    const text = e.code ? POLICY_ERRORS[e.code] : undefined
    throw text ? new ApiError(e.status, text, e.code, e.retryAfter) : e
  }
}

export interface ObservatoryService {
  /** GET /api/v1/observatory/runs (newest first; `all: true` is honoured for admins only) */
  runs(query?: RunsQuery, signal?: AbortSignal): Promise<RunPage | null>
  /** GET /api/v1/observatory/runs/{run_id}: steps, events, executions, AI calls and totals */
  run(runId: string, signal?: AbortSignal): Promise<RunDetail | null>
  /** GET /api/v1/observatory/traces/{correlation_id} */
  trace(correlationId: string, signal?: AbortSignal): Promise<Trace | null>
  /** GET /api/v1/observatory/executions */
  executions(query?: ExecutionsQuery, signal?: AbortSignal): Promise<ExecutionPage | null>
  /** GET /api/v1/observatory/executions/{execution_id} (redacted input preview only) */
  execution(executionId: string, signal?: AbortSignal): Promise<ExecutionDetail | null>
  /** GET /api/v1/observatory/ai-calls */
  aiCalls(query?: AiCallsQuery, signal?: AbortSignal): Promise<AiCallPage | null>
  /** GET /api/v1/observatory/analytics */
  analytics(query?: AnalyticsQuery, signal?: AbortSignal): Promise<Analytics | null>
  /** GET /api/v1/observatory/runs/{run_id}/operations: each step as Python, AI, not run or unknown, with why */
  operations(runId: string, signal?: AbortSignal): Promise<RunOperations | null>
  /** GET /api/v1/observatory/attention: runs awaiting approval, paused or failed */
  attention(signal?: AbortSignal): Promise<Attention[] | null>
  /** GET /api/v1/observatory/failures: failures grouped by workflow, plugin and error */
  failures(query?: FailuresQuery, signal?: AbortSignal): Promise<FailureGroup[] | null>
  /** GET /api/v1/observatory/recommendations: where AI could be replaced or switched off */
  recommendations(query?: RecommendationsQuery, signal?: AbortSignal): Promise<AiRecommendation[] | null>
  /** GET /api/v1/observatory/workflows/{workflow_id}/ai-policy */
  aiPolicy(workflowId: string, signal?: AbortSignal): Promise<AiPolicy | null>
  /**
   * PUT /api/v1/observatory/workflows/{workflow_id}/ai-policy (admin only; CSRF from the client).
   * Off: new runs are Python-only. On: back to the version's own setting (never wider). Runs that
   * already exist keep their setting.
   */
  setAiPolicy(workflowId: string, body: { ai_enabled: boolean; reason?: string }): Promise<AiPolicy | null>
  /**
   * GET /api/v1/artifact-store/status: whether the HDD artifact store can be used, its free space
   * (admins only; null = unknown) and per-agent usage against the quota (a user sees their own).
   */
  storage(signal?: AbortSignal): Promise<StorageStatus | null>
}

const live: ObservatoryService = {
  runs: async (query, signal) => must(await aureon.GET('/api/v1/observatory/runs', { params: { query }, signal })),
  run: async (runId, signal) =>
    must(await aureon.GET('/api/v1/observatory/runs/{run_id}', { params: { path: { run_id: runId } }, signal })),
  trace: async (correlationId, signal) =>
    must(
      await aureon.GET('/api/v1/observatory/traces/{correlation_id}', {
        params: { path: { correlation_id: correlationId } },
        signal,
      }),
    ),
  executions: async (query, signal) => must(await aureon.GET('/api/v1/observatory/executions', { params: { query }, signal })),
  execution: async (executionId, signal) =>
    must(
      await aureon.GET('/api/v1/observatory/executions/{execution_id}', {
        params: { path: { execution_id: executionId } },
        signal,
      }),
    ),
  aiCalls: async (query, signal) => must(await aureon.GET('/api/v1/observatory/ai-calls', { params: { query }, signal })),
  analytics: async (query, signal) => must(await aureon.GET('/api/v1/observatory/analytics', { params: { query }, signal })),
  operations: (runId, signal) =>
    phase5(async () => must(await aureon.GET('/api/v1/observatory/runs/{run_id}/operations', { params: { path: { run_id: runId } }, signal }))),
  attention: (signal) => phase5(async () => must(await aureon.GET('/api/v1/observatory/attention', { signal }))),
  failures: (query, signal) => phase5(async () => must(await aureon.GET('/api/v1/observatory/failures', { params: { query }, signal }))),
  recommendations: (query, signal) =>
    phase5(async () => must(await aureon.GET('/api/v1/observatory/recommendations', { params: { query }, signal }))),
  aiPolicy: (workflowId, signal) =>
    phase5(async () =>
      must(await aureon.GET('/api/v1/observatory/workflows/{workflow_id}/ai-policy', { params: { path: { workflow_id: workflowId } }, signal })),
    ),
  setAiPolicy: (workflowId, body) => {
    // Aureon keeps the reason (≤ 200 chars) in the policy and its audit log; empty is allowed
    const payload: AiPolicyIn = { ai_enabled: body.ai_enabled, reason: (body.reason ?? '').trim().slice(0, 200) }
    return phase5(async () =>
      must(await aureon.PUT('/api/v1/observatory/workflows/{workflow_id}/ai-policy', { params: { path: { workflow_id: workflowId } }, body: payload })),
    )
  },
  storage: (signal) => phase5(async () => must(await aureon.GET('/api/v1/artifact-store/status', { signal }))),
}

const none = async () => null
const mock: ObservatoryService = {
  runs: none,
  run: none,
  trace: none,
  executions: none,
  execution: none,
  aiCalls: none,
  analytics: none,
  operations: none,
  attention: none,
  failures: none,
  recommendations: none,
  aiPolicy: none,
  setAiPolicy: none,
  storage: none,
}

export const observatoryService: ObservatoryService = useMockAdapters() ? mock : live
