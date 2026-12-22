/**
 * Aureon HTTP client.
 *
 * Typed from the backend's own OpenAPI schema (src/api/openapi.json →
 * `npm run api:gen` → src/api/schema.d.ts), the same way ASTRA dev01 does it:
 *
 *   const r = await aureon.GET('/api/agents/{agent_id}/runs', { params: { path: { agent_id }, query: { limit: 20 } } })
 *   const page = must(r)
 *
 * A request that doesn't match the backend is a type error.
 *
 * - Session lives in an HttpOnly, SameSite=Strict cookie; the page never sees it.
 *   The API must be same-origin (nginx routes /api/* to Aureon).
 * - Unsafe methods echo the readable CSRF cookie (`__Host-aureon_csrf` over https,
 *   `aureon_csrf` on plain-http LAN) as `X-CSRF-Token`.
 * - Any 401 runs the `onUnauthorized` handlers (the auth store shows "Your session
 *   ended" and keeps open dialogs and drafts).
 * - Safe reads time out after 10 s and retry with backoff on network errors, 429,
 *   502/503/504; mutations are sent exactly once.
 */
import createClient, { type Middleware } from 'openapi-fetch'
import type { components, paths } from './schema'

export type { components, paths }
export type Schemas = components['schemas']

/** Where Aureon lives. Empty = same origin (production shape). */
export const API_BASE = String(import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const CSRF_COOKIES = ['__Host-aureon_csrf', 'aureon_csrf']
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])
const GET_TIMEOUT = 10_000
const GET_RETRIES = 2
const MAX_RETRY_WAIT = 8_000

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** FastAPI `detail.code`, e.g. reauth_failed, rate_limited */
    public code?: string,
    /** seconds, from Retry-After */
    public retryAfter?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type UnauthorizedHandler = (path: string) => void
const unauthorized = new Set<UnauthorizedHandler>()
/** Called whenever Aureon answers 401. Returns an unsubscribe. */
export const onUnauthorized = (fn: UnauthorizedHandler) => {
  unauthorized.add(fn)
  return () => {
    unauthorized.delete(fn)
  }
}
/** Endpoints whose 401 means "wrong credentials", not "session ended". */
const NOT_A_SESSION_401 = ['/api/auth/login']

/** The CSRF token from the login response, kept in memory as a fallback to the cookie. */
let csrfMemory: string | null = null
export const setCsrf = (t: string | null) => (csrfMemory = t)
export function csrfToken(cookie: string = globalThis.document?.cookie ?? ''): string | null {
  for (const part of cookie.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (CSRF_COOKIES.includes(part.slice(0, eq).trim())) return decodeURIComponent(part.slice(eq + 1).trim())
  }
  return csrfMemory
}

/** FastAPI errors: {detail: string | {code, detail} | [{msg}]} → readable text + code. */
export function errorMessage(body: unknown, fallback = 'Something went wrong'): { message: string; code?: string } {
  const d = (body as { detail?: unknown } | null)?.detail
  if (typeof d === 'string') return { message: d }
  if (Array.isArray(d)) return { message: d.map((x) => (x as { msg?: string }).msg).filter(Boolean).join('; ') || fallback }
  if (d && typeof d === 'object') {
    const o = d as { code?: string; detail?: string; message?: string }
    return { message: o.detail || o.message || (o.code ? o.code.replaceAll('_', ' ') : fallback), code: o.code }
  }
  return { message: fallback }
}

const sleep = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((res, rej) => {
    if (signal?.aborted) return rej(signal.reason)
    const t = setTimeout(res, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      rej(signal.reason)
    }, { once: true })
  })

const retryAfterMs = (v: string | null) => {
  if (!v) return null
  const s = Number(v)
  if (Number.isFinite(s)) return Math.max(0, s * 1000)
  const at = Date.parse(v)
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : null
}

/**
 * fetch with a timeout and retries for safe reads. Mutations pass straight through.
 * The global fetch is looked up per call so tests can stub it.
 */
export function resilientFetch(base: typeof fetch = (i, o) => globalThis.fetch(i, o)): typeof fetch {
  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    if (!SAFE.has(req.method.toUpperCase())) return base(req)
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController()
      const outer = req.signal
      const abort = () => ctl.abort(outer?.reason)
      outer?.addEventListener('abort', abort, { once: true })
      const timer = setTimeout(() => ctl.abort(new DOMException('Timed out', 'TimeoutError')), GET_TIMEOUT)
      let attemptReq: Request
      try {
        attemptReq = new Request(req.clone(), { signal: ctl.signal })
      } catch {
        attemptReq = req.clone() // runtimes that reject foreign signals (jsdom): no timeout
      }
      try {
        const res = await base(attemptReq)
        const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504
        if (!retryable || attempt >= GET_RETRIES) return res
        const wait = retryAfterMs(res.headers.get('retry-after')) ?? 400 * 2 ** attempt
        if (wait > MAX_RETRY_WAIT) return res
        await sleep(wait, outer)
      } catch (e) {
        if (outer?.aborted || attempt >= GET_RETRIES) throw e
        await sleep(400 * 2 ** attempt, outer)
      } finally {
        clearTimeout(timer)
        outer?.removeEventListener('abort', abort)
      }
    }
  }
}

export const authMiddleware: Middleware = {
  onRequest({ request }) {
    if (!SAFE.has(request.method.toUpperCase())) {
      const t = csrfToken()
      if (t) request.headers.set('X-CSRF-Token', t)
    }
    return request
  },
  onResponse({ request, response }) {
    if (response.status === 401) {
      const path = new URL(request.url, globalThis.location?.href ?? 'http://localhost').pathname
      if (!NOT_A_SESSION_401.includes(path)) unauthorized.forEach((fn) => fn(path))
    }
    return response
  },
}

/**
 * Everything in flight belongs to the current session. Signing out aborts it all,
 * so no stale response from the previous session can land afterwards.
 */
let session = new AbortController()
export function abortSession() {
  session.abort(new DOMException('Signed out', 'AbortError'))
  session = new AbortController()
  inflight.clear()
}
const anySignal = (a: AbortSignal | null | undefined, b: AbortSignal): AbortSignal => {
  if (!a) return b
  const any = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any
  if (any) return any([a, b])
  const c = new AbortController()
  const on = (s: AbortSignal) => () => c.abort(s.reason)
  if (a.aborted) c.abort(a.reason)
  else if (b.aborted) c.abort(b.reason)
  else {
    a.addEventListener('abort', on(a), { once: true })
    b.addEventListener('abort', on(b), { once: true })
  }
  return c.signal
}

/**
 * Identical GETs that are already in flight share one network request; each caller
 * gets its own copy of the response. Writes are never shared.
 */
const inflight = new Map<string, Promise<Response>>()
export const inflightCount = () => inflight.size
/** Rejects when the given session is signed out (works even where Request rejects foreign signals). */
const untilAborted = (s: AbortSignal) =>
  new Promise<never>((_res, rej) => {
    if (s.aborted) return rej(s.reason)
    s.addEventListener('abort', () => rej(s.reason), { once: true })
  })
const withSignal = (req: Request, signal: AbortSignal) => {
  try {
    return new Request(req, { signal })
  } catch {
    return req
  }
}
function sessionFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const own = session.signal
    const signal = anySignal(req.signal, own)
    if (req.method.toUpperCase() !== 'GET') return Promise.race([base(withSignal(req, signal)), untilAborted(own)])
    const key = req.url
    let p = inflight.get(key)
    if (!p) {
      // the shared request follows the session, not any one caller
      let shared: Request
      try {
        shared = new Request(req, { signal: session.signal })
      } catch {
        shared = req
      }
      p = Promise.race([base(shared), untilAborted(own)]).finally(() => inflight.delete(key))
      inflight.set(key, p)
    }
    const mine = p.then((r) => r.clone())
    if (!req.signal) return mine
    return new Promise<Response>((res, rej) => {
      if (req.signal.aborted) return rej(req.signal.reason)
      req.signal.addEventListener('abort', () => rej(req.signal.reason), { once: true })
      mine.then(res, rej)
    })
  }
}

export function createAureonClient(baseUrl = API_BASE, fetchImpl?: typeof fetch) {
  const client = createClient<paths>({
    baseUrl: baseUrl || globalThis.location?.origin || 'http://localhost',
    credentials: 'include',
    fetch: sessionFetch(resilientFetch(fetchImpl ? (i, o) => fetchImpl(i, o) : undefined)),
  })
  client.use(authMiddleware)
  return client
}

/** The typed client every Aureon adapter uses. */
export const aureon = createAureonClient()

/**
 * Unwrap an openapi-fetch result: the data, or an ApiError carrying the status,
 * FastAPI error code and Retry-After.
 */
export function must<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.error !== undefined || !r.response.ok) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    const ra = retryAfterMs(r.response.headers.get('retry-after'))
    throw new ApiError(r.response.status, message, code, ra == null ? undefined : Math.round(ra / 1000))
  }
  return r.data as T
}

/**
 * Which adapter family to use. Components never choose; services and stores do.
 * Production builds talk to Aureon unless VITE_ADAPTER=mock; `npm run dev` and tests use mocks
 * unless VITE_ADAPTER=aureon.
 */
export const useMockAdapters = () => (import.meta.env.VITE_ADAPTER ?? (import.meta.env.PROD ? 'aureon' : 'mock')) !== 'aureon'

/** Small helper for mock latency. */
export const mockDelay = (ms = 500) => new Promise((r) => setTimeout(r, ms))

/** A same-origin relative path, safe to redirect to after sign-in. */
export const safeRedirect = (p: string | null | undefined) => (p && p.startsWith('/') && !p.startsWith('//') && !p.includes('\\') ? p : '/')
