/**
 * Aureon HTTP client.
 *
 * - Session lives in an HttpOnly, SameSite=Strict cookie; we never see the token.
 * - Unsafe methods echo the readable `__Host-aureon_csrf` cookie as `X-CSRF-Token`
 *   (double-submit; Aureon checks it equals HMAC(secret, session)).
 * - 401 on any request means the session expired: `onUnauthorized` handlers run
 *   (the auth store drops to the "Your session ended" screen and keeps drafts).
 * - Safe GETs time out after 10 s and retry with backoff; mutations never retry.
 * - Every request is abortable; pass an AbortSignal from the caller.
 */

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'
const CSRF_COOKIE = '__Host-aureon_csrf'
const GET_TIMEOUT = 10_000
const GET_RETRIES = 2

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public retryAfter?: number,
  ) {
    super(message)
  }
}

type UnauthorizedHandler = () => void
const unauthorized = new Set<UnauthorizedHandler>()
export const onUnauthorized = (fn: UnauthorizedHandler) => {
  unauthorized.add(fn)
  return () => unauthorized.delete(fn)
}

/** The CSRF token from the login response, kept in memory as a fallback to the cookie. */
let csrfMemory: string | null = null
export const setCsrf = (t: string | null) => (csrfMemory = t)
export function csrfToken(): string | null {
  if (typeof document !== 'undefined') {
    const m = document.cookie.split('; ').find((c) => c.startsWith(CSRF_COOKIE + '='))
    if (m) return decodeURIComponent(m.slice(CSRF_COOKIE.length + 1))
  }
  return csrfMemory
}

/** FastAPI errors: {detail: string | {code, detail} | [{msg}]} → readable text. */
export function errorMessage(body: unknown, fallback = 'Something went wrong'): { message: string; code?: string } {
  const d = (body as { detail?: unknown } | null)?.detail
  if (typeof d === 'string') return { message: d }
  if (Array.isArray(d)) return { message: d.map((x) => (x as { msg?: string }).msg).filter(Boolean).join('; ') || fallback }
  if (d && typeof d === 'object') {
    const o = d as { code?: string; detail?: string }
    return { message: o.detail || fallback, code: o.code }
  }
  return { message: fallback }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  signal?: AbortSignal
  /** Client-generated id so a future backend can dedupe creates. */
  requestId?: string
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      rej(new DOMException('Aborted', 'AbortError'))
    })
  })

export async function request<T>(path: string, o: RequestOptions = {}): Promise<T> {
  const method = o.method || 'GET'
  const safe = method === 'GET'
  const url = new URL(API_BASE + path, typeof location === 'undefined' ? 'http://localhost' : location.origin)
  for (const [k, v] of Object.entries(o.query || {})) if (v != null) url.searchParams.set(k, String(v))

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (o.body !== undefined) headers['Content-Type'] = 'application/json'
  if (!safe) {
    const t = csrfToken()
    if (t) headers['X-CSRF-Token'] = t
  }
  if (o.requestId) headers['X-Request-Id'] = o.requestId

  for (let attempt = 0; ; attempt++) {
    const ctl = new AbortController()
    const abort = () => ctl.abort()
    o.signal?.addEventListener('abort', abort)
    const timer = safe ? setTimeout(abort, GET_TIMEOUT) : undefined
    try {
      const res = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: ctl.signal,
      })
      if (res.status === 401) {
        unauthorized.forEach((fn) => fn())
        throw new ApiError(401, 'Your session ended')
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        const { message, code } = errorMessage(body, res.statusText)
        const ra = Number(res.headers.get('Retry-After')) || undefined
        const err = new ApiError(res.status, message, code, ra)
        if (safe && res.status >= 500 && attempt < GET_RETRIES) throw err
        throw Object.assign(err, { final: true })
      }
      if (res.status === 204) return undefined as T
      return (await res.json()) as T
    } catch (e) {
      const final = (e as { final?: boolean }).final || (e as ApiError).status === 401 || o.signal?.aborted
      if (!safe || final || attempt >= GET_RETRIES) throw e
      await sleep(400 * 2 ** attempt, o.signal)
    } finally {
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', abort)
    }
  }
}

export const api = {
  get: <T>(p: string, o?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(p, { ...o, method: 'GET' }),
  post: <T>(p: string, body?: unknown, o?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(p, { ...o, method: 'POST', body }),
  put: <T>(p: string, body?: unknown, o?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(p, { ...o, method: 'PUT', body }),
  del: <T>(p: string, o?: Omit<RequestOptions, 'method' | 'body'>) => request<T>(p, { ...o, method: 'DELETE' }),
}

/** Which adapter family to use. Components never choose; services do. */
export const useMockAdapters = () => (import.meta.env.VITE_ADAPTER ?? 'mock') !== 'aureon'

/** Small helper for mock latency. */
export const mockDelay = (ms = 500) => new Promise((r) => setTimeout(r, ms))

/** A same-origin relative path, safe to redirect to after sign-in. */
export const safeRedirect = (p: string | null | undefined) => (p && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : '/')
