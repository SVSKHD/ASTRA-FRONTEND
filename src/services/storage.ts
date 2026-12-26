import { API_BASE, ApiError, aureon, must, useMockAdapters } from '@/api/client'
import type {
  StorageAction,
  StorageConfig,
  StorageDuplicates,
  StorageFolderPage,
  StorageItemsPage,
  StorageItemsQuery,
  StorageOperation,
  StorageOverview,
  StoragePlan,
  StorageTrash,
} from './storage.types'

export type * from './storage.types'

/**
 * Aureon Storage Manager (/api/v1/storage, contract in docs/storage-api.md). Admin only.
 *
 * The browser never changes a file: `plan` asks Aureon what an action would do (changes nothing),
 * `execute` sends that plan once with the password, and a host agent carries it out. CSRF is added
 * by the shared client. A route this Aureon doesn't serve yet becomes `needs_update`; mock mode has
 * no storage at all (never sample data).
 *
 * The routes aren't in the generated OpenAPI schema yet, so the paths are typed here.
 */
type Answer = { data?: unknown; error?: unknown; response: Response }
type Init = { params?: { path?: Record<string, string>; query?: Record<string, unknown> }; body?: unknown; signal?: AbortSignal; parseAs?: 'text' }
type Send = (path: string, init?: Init) => Promise<Answer>
const http = aureon as unknown as Record<'GET' | 'POST' | 'PUT', Send>

const BASE = '/api/v1/storage'
export const MAX_PLAN_IDS = 200
export const NEEDS_STORAGE = 'Storage needs an Aureon update that isn’t on this server yet.'

const ERROR_TEXT: Record<string, string> = {
  reauth_failed: 'That password was not accepted.',
  plan_not_found: 'This check expired or was already used. Check again.',
  nothing_to_do: 'Nothing in this selection can be changed.',
  agent_unavailable: 'The storage agent on the server isn’t running, so nothing was changed.',
  preview_unavailable: 'Aureon can’t read this file, so there is no preview.',
}

/** The route itself is absent: 405, or a 404 without Aureon's own error code. */
const routeMissing = (e: ApiError) => e.status === 405 || (e.status === 404 && !e.code)

async function call<T>(send: () => Promise<Answer>): Promise<T> {
  if (useMockAdapters()) throw new ApiError(0, 'Not connected to Aureon', 'not_connected')
  try {
    return must(await send()) as T
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    if (routeMissing(e)) throw new ApiError(e.status, NEEDS_STORAGE, 'needs_update')
    const text = e.code ? ERROR_TEXT[e.code] : undefined
    throw text ? new ApiError(e.status, text, e.code, e.retryAfter) : e
  }
}

const clean = (q: object) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ''))
const clamp = (n: number | undefined, max: number) => (n == null ? undefined : Math.max(1, Math.min(max, Math.floor(n))))

export const storageService = {
  /** GET /overview */
  overview: (signal?: AbortSignal) => call<StorageOverview>(() => http.GET(`${BASE}/overview`, { signal })),
  /** GET /items (limit at most 200) */
  items: (query: StorageItemsQuery = {}, signal?: AbortSignal) =>
    call<StorageItemsPage>(() => http.GET(`${BASE}/items`, { params: { query: clean({ ...query, limit: clamp(query.limit, 200) }) }, signal })),
  /** GET /folders: the libraries, or one folder of one library */
  folder: (root?: string, path = '', page: { limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    call<StorageFolderPage>(() => http.GET(`${BASE}/folders`, { params: { query: clean({ root, path, limit: clamp(page.limit, 200), offset: page.offset }) }, signal })),
  /** GET /items/{id}/preview: the address an <img>, <video> or <audio> loads (same-origin cookie) */
  previewUrl: (id: string) => `${API_BASE}${BASE}/items/${encodeURIComponent(id)}/preview`,
  /** GET /items/{id}/preview as plain text; the caller shows it as text, never as markup */
  previewText: async (id: string, signal?: AbortSignal) =>
    (await call<string | undefined>(() => http.GET(`${BASE}/items/{item_id}/preview`, { params: { path: { item_id: id } }, parseAs: 'text', signal }))) ?? '',
  /** GET /duplicates */
  duplicates: (signal?: AbortSignal) => call<StorageDuplicates>(() => http.GET(`${BASE}/duplicates`, { signal })),
  /** POST /plans: what the action would do. Changes nothing. */
  plan: (action: StorageAction, ids: string[]) => call<StoragePlan>(() => http.POST(`${BASE}/plans`, { body: { action, ids } })),
  /** POST /plans/{plan_id}/execute: runs that plan once. The password is sent once and never kept. */
  execute: (planId: string, password: string) =>
    call<StorageOperation>(() => http.POST(`${BASE}/plans/{plan_id}/execute`, { params: { path: { plan_id: planId } }, body: { password, confirm: true } })),
  /** GET /operations: {items}, newest first */
  operations: async (limit = 50, signal?: AbortSignal) =>
    (await call<{ items: StorageOperation[] }>(() => http.GET(`${BASE}/operations`, { params: { query: { limit } }, signal }))).items,
  /** GET /operations/{id} */
  operation: (id: string, signal?: AbortSignal) =>
    call<StorageOperation>(() => http.GET(`${BASE}/operations/{operation_id}`, { params: { path: { operation_id: id } }, signal })),
  /** GET /trash */
  trash: (signal?: AbortSignal) => call<StorageTrash>(() => http.GET(`${BASE}/trash`, { signal })),
  /** PUT /config */
  saveConfig: (body: StorageConfig) => call<StorageConfig>(() => http.PUT(`${BASE}/config`, { body })),
}
