import { aureon, must, useMockAdapters, type Schemas, type paths } from '@/api/client'
import { notConnected } from './plugins'

/**
 * Aureon workflows (/api/v1/workflows, Phase 2): immutable workflow versions and runs. Reads are
 * open to signed-in users; starting a run needs CSRF (added by the client) and an
 * Idempotency-Key. Types come from the backend's OpenAPI schema.
 *
 * One user action = one key. `prepareRun` mints the key when the user acts; retrying that same
 * action (a timeout, a 5xx) calls `start()` again with the same key, so Aureon returns the run it
 * already made (200, created=false) instead of starting a second one. A new click prepares anew.
 */
// The plugins schema module and the GitHub Actions one both define `WorkflowOut`; FastAPI
// disambiguates them by module path in the OpenAPI document.
export type Workflow = Schemas['app__schemas__plugins__WorkflowOut']
export type WorkflowPage = Schemas['Page_WorkflowOut_']
export type WorkflowDetail = Schemas['WorkflowDetailOut']
export type WorkflowVersionBrief = Schemas['WorkflowVersionBrief']
export type WorkflowVersion = Schemas['WorkflowVersionOut']
export type RunStart = Schemas['RunStartIn']
export type RunStarted = Schemas['RunStartOut']
export type WorkflowListQuery = NonNullable<paths['/api/v1/workflows']['get']['parameters']['query']>

export interface PreparedRun {
  /** the Idempotency-Key for this user action; reused by every start() */
  readonly idempotencyKey: string
  /** POST …/runs. 201 = started now, 200 = the run this key already started (`created: false`). */
  start(): Promise<RunStarted>
}

export interface WorkflowsService {
  /** GET /api/v1/workflows */
  list(query?: WorkflowListQuery, signal?: AbortSignal): Promise<WorkflowPage | null>
  /** GET /api/v1/workflows/{workflow_id} */
  get(workflowId: string, signal?: AbortSignal): Promise<WorkflowDetail | null>
  /** GET /api/v1/workflows/{workflow_id}/versions (newest first) */
  versions(workflowId: string, signal?: AbortSignal): Promise<WorkflowVersionBrief[] | null>
  /** GET /api/v1/workflows/{workflow_id}/versions/{version} */
  version(workflowId: string, version: number, signal?: AbortSignal): Promise<WorkflowVersion | null>
  /** Prepare one "run this workflow version" action with its own Idempotency-Key. */
  prepareRun(workflowId: string, version: number, body?: RunStart): PreparedRun
}

/** A fresh Idempotency-Key (Aureon accepts 8–128 chars). Never derived from data or reused across actions. */
export const newIdempotencyKey = (): string => `astra-run-${crypto.randomUUID()}`

const live: WorkflowsService = {
  list: async (query, signal) => must(await aureon.GET('/api/v1/workflows', { params: { query }, signal })),
  get: async (workflowId, signal) =>
    must(await aureon.GET('/api/v1/workflows/{workflow_id}', { params: { path: { workflow_id: workflowId } }, signal })),
  versions: async (workflowId, signal) =>
    must(await aureon.GET('/api/v1/workflows/{workflow_id}/versions', { params: { path: { workflow_id: workflowId } }, signal })),
  version: async (workflowId, version, signal) =>
    must(
      await aureon.GET('/api/v1/workflows/{workflow_id}/versions/{version}', {
        params: { path: { workflow_id: workflowId, version } },
        signal,
      }),
    ),
  prepareRun(workflowId, version, body = { inputs: {} }) {
    const idempotencyKey = newIdempotencyKey()
    return {
      idempotencyKey,
      start: async () =>
        must(
          await aureon.POST('/api/v1/workflows/{workflow_id}/versions/{version}/runs', {
            params: { path: { workflow_id: workflowId, version }, header: { 'Idempotency-Key': idempotencyKey } },
            body,
          }),
        ),
    }
  },
}

const none = async () => null
const mock: WorkflowsService = {
  list: none,
  get: none,
  versions: none,
  version: none,
  prepareRun: () => ({
    idempotencyKey: newIdempotencyKey(),
    start: async () => {
      throw notConnected()
    },
  }),
}

export const workflowsService: WorkflowsService = useMockAdapters() ? mock : live
