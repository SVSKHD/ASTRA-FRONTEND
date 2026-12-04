import { ApiError, createAureonClient, csrfToken, errorMessage, must, onUnauthorized, safeRedirect, setCsrf } from './client'

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('Aureon client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    setCsrf(null)
  })

  it('sends the CSRF header on unsafe methods only, with credentials', async () => {
    setCsrf('tok123')
    const seen: Request[] = []
    const c = createAureonClient('http://aureon.test', async (i, o) => (seen.push(new Request(i, o)), json(200, { revoked: 1 })))
    await c.POST('/api/auth/sessions/revoke-all')
    await c.GET('/api/auth/sessions')
    expect(seen[0].headers.get('X-CSRF-Token')).toBe('tok123')
    expect(seen[1].headers.get('X-CSRF-Token')).toBeNull()
    expect(seen[0].credentials).toBe('include')
  })

  it('reads either CSRF cookie name', () => {
    expect(csrfToken('a=1; __Host-aureon_csrf=abc')).toBe('abc')
    expect(csrfToken('aureon_csrf=x%20y')).toBe('x y')
  })

  it('runs the 401 hook for an expired session but not for a failed login', async () => {
    const hook = vi.fn()
    const off = onUnauthorized(hook)
    const c = createAureonClient('http://aureon.test', async () => json(401, { detail: 'nope' }))
    await expect(c.GET('/api/auth/me').then(must)).rejects.toBeInstanceOf(ApiError)
    expect(hook).toHaveBeenCalledWith('/api/auth/me')
    hook.mockClear()
    await c.POST('/api/auth/login', { body: { email: 'a@b.c', password: 'x' } })
    expect(hook).not.toHaveBeenCalled()
    off()
  })

  it('never retries mutations; retries safe reads on 503 with backoff', async () => {
    vi.useFakeTimers()
    const f = vi.fn(async () => new Response('down', { status: 503 }))
    const c = createAureonClient('http://aureon.test', f)
    await c.POST('/api/agents/{agent_id}/pause', { params: { path: { agent_id: 'a' } } })
    expect(f).toHaveBeenCalledTimes(1)
    f.mockClear()
    const p = c.GET('/api/agents')
    await vi.runAllTimersAsync()
    expect((await p).response.status).toBe(503)
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('must() carries status, FastAPI code and Retry-After', async () => {
    const c = createAureonClient('http://aureon.test', async () => json(429, { detail: { code: 'rate_limited', detail: 'slow down' } }, { 'Retry-After': '300' }))
    await expect(c.POST('/api/auth/login', { body: { email: 'a', password: 'b' } }).then(must)).rejects.toMatchObject({ status: 429, code: 'rate_limited', retryAfter: 300 })
  })

  it('normalises FastAPI errors', () => {
    expect(errorMessage({ detail: 'x' }).message).toBe('x')
    expect(errorMessage({ detail: { code: 'reauth_failed' } })).toEqual({ message: 'reauth failed', code: 'reauth_failed' })
    expect(errorMessage({ detail: [{ msg: 'a' }, { msg: 'b' }] }).message).toBe('a; b')
  })

  it('only allows same-origin relative redirects', () => {
    expect(safeRedirect('/todo')).toBe('/todo')
    expect(safeRedirect('//evil.com')).toBe('/')
    expect(safeRedirect('https://evil.com')).toBe('/')
    expect(safeRedirect('/\\evil')).toBe('/')
  })
})
