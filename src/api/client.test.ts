import { ApiError, errorMessage, onUnauthorized, request, safeRedirect, setCsrf } from './client'

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('Aureon client', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends the CSRF header on unsafe methods only, with credentials', async () => {
    setCsrf('tok123')
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(200, { ok: true }))
    await request('/x', { method: 'POST', body: { a: 1 } })
    await request('/y')
    const [, post] = f.mock.calls[0] as [URL, RequestInit]
    const [, get] = f.mock.calls[1] as [URL, RequestInit]
    expect((post.headers as Record<string, string>)['X-CSRF-Token']).toBe('tok123')
    expect((get.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined()
    expect(post.credentials).toBe('include')
  })

  it('runs the 401 hook and throws', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(401, { detail: 'nope' }))
    const hook = vi.fn()
    const off = onUnauthorized(hook)
    await expect(request('/auth/me')).rejects.toBeInstanceOf(ApiError)
    expect(hook).toHaveBeenCalledOnce()
    off()
  })

  it('never retries mutations, retries GETs on 5xx', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(503, { detail: 'down' }))
    await expect(request('/m', { method: 'POST' })).rejects.toMatchObject({ status: 503 })
    expect(f).toHaveBeenCalledTimes(1)
    f.mockClear()
    vi.useFakeTimers()
    const p = request('/g').catch((e) => e)
    await vi.runAllTimersAsync()
    expect(await p).toMatchObject({ status: 503 })
    expect(f).toHaveBeenCalledTimes(3)
    vi.useRealTimers()
  })

  it('reads Retry-After on 429', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(429, { detail: 'slow down' }, { 'Retry-After': '300' }))
    await expect(request('/auth/login', { method: 'POST' })).rejects.toMatchObject({ status: 429, retryAfter: 300 })
  })

  it('normalises FastAPI errors', () => {
    expect(errorMessage({ detail: 'x' }).message).toBe('x')
    expect(errorMessage({ detail: { code: 'c', detail: 'y' } })).toEqual({ message: 'y', code: 'c' })
    expect(errorMessage({ detail: [{ msg: 'a' }, { msg: 'b' }] }).message).toBe('a; b')
  })

  it('only allows same-origin relative redirects', () => {
    expect(safeRedirect('/todo')).toBe('/todo')
    expect(safeRedirect('//evil.com')).toBe('/')
    expect(safeRedirect('https://evil.com')).toBe('/')
    expect(safeRedirect('/\\evil')).toBe('/')
  })
})
