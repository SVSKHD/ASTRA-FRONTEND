import type { Client } from 'openapi-fetch'
import type { components, paths } from '@/api/studio'
import { API_BASE, ApiError, aureon, csrfToken, must, useMockAdapters } from '@/api/client'

/**
 * Spasta Studio (/api/v1/studio). Types come from the pinned contract (src/api/openapi-studio.json,
 * docs/studio-api.md), the transport is the app's one client: session cookie, CSRF, retried reads,
 * writes sent once. Mock mode has no Studio at all (never sample data).
 */
type S = components['schemas']
export type StudioBrand = S['StudioBrandOut']
export type StudioCapability = StudioBrand['capabilities'][number]
export type StudioGrant = S['StudioGrantOut']
export type StudioProjectSummary = S['StudioProjectSummary']
export type StudioProjectPage = S['StudioProjectPage']
export type StudioProject = S['StudioProjectOut']
export type StudioProjectState = StudioProject['state']
export type StudioProjectNew = S['StudioProjectNewIn']
export type StudioAsset = S['StudioAssetOut']
export type StudioRevision = S['StudioRevisionOut']
export type StudioRevisionInput = S['StudioRevisionIn']
export type StudioApproval = S['StudioApprovalOut']
export type StudioApprovalInput = S['StudioApprovalIn']
export type StudioDestination = S['StudioDestinationIn']
export type StudioAccount = S['StudioAccountOut']
export type StudioJob = S['StudioJobOut']
export type StudioUpload = S['StudioUploadOut']
export type StudioUploadInput = S['StudioUploadIn']
export type StudioUploadRole = StudioUploadInput['role']

export const CAPABILITIES: StudioCapability[] = ['view', 'edit', 'approve', 'publish', 'connect']
export const NEEDS_STUDIO = 'Studio needs an Aureon update that isn’t on this server yet.'

/** What only an administrator of the server can put right. */
const ADMIN_CODES = ['engine_offline', 'compositor_off', 'storage_unavailable', 'storage_low']

const http = aureon as unknown as Client<paths>
/** The contract lists the header on every write; the client's middleware sets the same value. */
const header = () => ({ 'X-CSRF-Token': csrfToken() ?? '' })

/** The route itself is absent: 405, or a 404 without Studio's own code. */
const routeMissing = (e: ApiError) => e.status === 405 || (e.status === 404 && !e.code)

async function call<T>(send: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  if (useMockAdapters()) throw new ApiError(0, 'Not connected to Aureon', 'not_connected')
  try {
    return must(await send())
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (routeMissing(e)) throw new ApiError(e.status, NEEDS_STUDIO, 'needs_update')
    if (e.code && ADMIN_CODES.includes(e.code)) throw new ApiError(e.status, `${e.message} An administrator has to look at this.`, e.code, e.retryAfter)
    throw e
  }
}

export const studioService = {
  brands: () => call(() => http.GET('/api/v1/studio/brands')),

  // --- access (administrators) ---
  grants: () => call(() => http.GET('/api/v1/studio/grants')),
  setGrant: (brand: string, user_id: string, capabilities: StudioCapability[]) =>
    call(() => http.PUT('/api/v1/studio/brands/{brand}/grants/{user_id}', { params: { path: { brand, user_id }, header: header() }, body: { capabilities } })),
  removeGrant: async (brand: string, user_id: string) => {
    await call<unknown>(() => http.DELETE('/api/v1/studio/brands/{brand}/grants/{user_id}', { params: { path: { brand, user_id }, header: header() } }))
  },

  // --- projects ---
  projects: (brand: string, query: { state?: StudioProjectState; cursor?: string; limit?: number } = {}) =>
    call(() => http.GET('/api/v1/studio/brands/{brand}/projects', { params: { path: { brand }, query } })),
  createProject: (brand: string, body: StudioProjectNew) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/projects', { params: { path: { brand }, header: header() }, body })),
  project: (brand: string, project_id: string) =>
    call(() => http.GET('/api/v1/studio/brands/{brand}/projects/{project_id}', { params: { path: { brand, project_id } } })),
  revision: (brand: string, project_id: string, number: number) =>
    call(() => http.GET('/api/v1/studio/brands/{brand}/projects/{project_id}/revisions/{number}', { params: { path: { brand, project_id, number } } })),
  revise: (brand: string, project_id: string, body: StudioRevisionInput) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/projects/{project_id}/revisions', { params: { path: { brand, project_id }, header: header() }, body })),
  /** The address a <video> or <img> loads (same-origin cookie, ranges). Null while the file is archived or deleted. */
  assetUrl: (a: Pick<StudioAsset, 'url'> | null | undefined) => (a?.url ? API_BASE + a.url : null),

  /** A list item names its cover only by id; same address as the asset's own `url`. */
  coverUrl: (p: Pick<StudioProjectSummary, 'brand_id' | 'id' | 'cover_asset_id'>) =>
    p.cover_asset_id ? `${API_BASE}/api/v1/studio/brands/${encodeURIComponent(p.brand_id)}/projects/${encodeURIComponent(p.id)}/assets/${encodeURIComponent(p.cover_asset_id)}/content` : null,

  // --- approval ---
  accounts: (brand: string) => call(() => http.GET('/api/v1/studio/brands/{brand}/accounts', { params: { path: { brand } } })),
  approve: (brand: string, project_id: string, body: StudioApprovalInput) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/projects/{project_id}/approvals', { params: { path: { brand, project_id }, header: header() }, body })),
  withdraw: (brand: string, project_id: string, approval_id: string) =>
    call(() => http.DELETE('/api/v1/studio/brands/{brand}/projects/{project_id}/approvals/{approval_id}', { params: { path: { brand, project_id, approval_id }, header: header() } })),

  // --- jobs ---
  startImport: (brand: string, folder: string, idempotency_key: string) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/imports', { params: { path: { brand }, header: header() }, body: { folder, idempotency_key } })),
  jobs: (brand: string, query: { kind?: string; open_only?: boolean; limit?: number } = {}) =>
    call(() => http.GET('/api/v1/studio/brands/{brand}/jobs', { params: { path: { brand }, query } })),
  job: (brand: string, job_id: string) => call(() => http.GET('/api/v1/studio/brands/{brand}/jobs/{job_id}', { params: { path: { brand, job_id } } })),
  cancelJob: (brand: string, job_id: string) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/jobs/{job_id}/cancel', { params: { path: { brand, job_id }, header: header() } })),

  // --- uploads ---
  startUpload: (brand: string, project_id: string, body: StudioUploadInput) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/projects/{project_id}/uploads', { params: { path: { brand, project_id }, header: header() }, body })),
  upload: (brand: string, project_id: string, upload_id: string) =>
    call(() => http.GET('/api/v1/studio/brands/{brand}/projects/{project_id}/uploads/{upload_id}', { params: { path: { brand, project_id, upload_id } } })),
  sendPiece: (brand: string, project_id: string, upload_id: string, offset: number, piece: ArrayBuffer, signal?: AbortSignal) =>
    call(() =>
      http.PUT('/api/v1/studio/brands/{brand}/projects/{project_id}/uploads/{upload_id}', {
        params: { path: { brand, project_id, upload_id }, query: { offset }, header: header() },
        body: piece as never, // raw bytes: the generator types a binary body as text
        bodySerializer: (b: unknown) => b as BodyInit,
        headers: { 'Content-Type': 'application/octet-stream' },
        signal,
      }),
    ),
  completeUpload: (brand: string, project_id: string, upload_id: string) =>
    call(() => http.POST('/api/v1/studio/brands/{brand}/projects/{project_id}/uploads/{upload_id}/complete', { params: { path: { brand, project_id, upload_id }, header: header() } })),
  abandonUpload: async (brand: string, project_id: string, upload_id: string) => {
    await call<unknown>(() => http.DELETE('/api/v1/studio/brands/{brand}/projects/{project_id}/uploads/{upload_id}', { params: { path: { brand, project_id, upload_id }, header: header() } }))
  },
}
