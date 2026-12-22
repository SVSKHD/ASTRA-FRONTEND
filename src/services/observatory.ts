import { aureon, must, useMockAdapters, type Schemas, type paths } from '@/api/client'

/**
 * Aureon observatory (/api/v1/observatory, Phase 2): durable traces of runs, plugin executions
 * and AI calls. Read-only. A user sees their own rows, an admin everyone's; anything else is a
 * 404 (Aureon does not reveal existence). Types come from the backend's OpenAPI schema.
 *
 * Mock mode has no observatory: every read answers null ("not connected").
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

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } } ? NonNullable<Q> : never
export type RunsQuery = Query<'/api/v1/observatory/runs'>
export type ExecutionsQuery = Query<'/api/v1/observatory/executions'>
export type AiCallsQuery = Query<'/api/v1/observatory/ai-calls'>
export type AnalyticsQuery = Query<'/api/v1/observatory/analytics'>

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
}

export const observatoryService: ObservatoryService = useMockAdapters() ? mock : live
