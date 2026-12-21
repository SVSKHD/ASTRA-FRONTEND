import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, aureon as typed } from '@/api/client'
import { __test, toWritingError } from './writingAssistant'

// the same client object, without its deep path types (vi.spyOn can't infer through them)
const aureon = typed as unknown as { GET: (...a: unknown[]) => Promise<unknown>; POST: (...a: unknown[]) => Promise<unknown> }
const res = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers })
const req = { mode: 'check' as const, kinds: ['spelling' as const], action: null, style: 'neutral' as const, format: 'plain' as const, segments: [{ id: 's0', text: 'Please reveiw' }] }

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('writing service (live adapter, Aureon)', () => {
  it('posts only the segments to the writing endpoint and validates the answer', async () => {
    const post = vi.spyOn(aureon, 'POST').mockResolvedValue({
      data: { provider: 'anthropic', model: 'claude-haiku-5-5', suggestions: [{ segment: 's0', start: 7, end: 13, original: 'reveiw', replacement: 'review', category: 'spelling', explanation: 'Spelling' }] },
      response: res(200),
    } as never)
    const out = await __test.live.suggest(req)
    expect(out.model).toBe('claude-haiku-5-5')
    expect(out.suggestions).toHaveLength(1)
    const [path, init] = post.mock.calls[0] as unknown as [string, { body: unknown }]
    expect(path).toBe('/api/v1/writing/suggest')
    expect(init.body).toEqual(req) // nothing but the request: no ids, no metadata
  })

  it('reads the server config (real provider and model)', async () => {
    vi.spyOn(aureon, 'GET').mockResolvedValue({ data: { enabled: true, provider: 'anthropic', model: 'claude-haiku-5-5', max_chars: 3000, max_segments: 4 }, response: res(200) } as never)
    expect(await __test.live.config()).toMatchObject({ state: 'ready', provider: 'anthropic', model: 'claude-haiku-5-5', maxChars: 3000, maxSegments: 4 })
  })

  it('reports a server without the endpoint as unsupported (no fake availability)', async () => {
    vi.spyOn(aureon, 'GET').mockResolvedValue({ error: { detail: 'Not Found' }, response: res(404) } as never)
    await expect(__test.live.config()).rejects.toMatchObject({ kind: 'unsupported' })
  })

  it('maps rate limits with Retry-After', async () => {
    vi.spyOn(aureon, 'POST').mockResolvedValue({ error: { detail: { code: 'rate_limited', message: 'slow down' } }, response: res(429, { 'retry-after': '12' }) } as never)
    await expect(__test.live.suggest(req)).rejects.toMatchObject({ kind: 'rate', retryAfterMs: 12_000 })
  })

  it('rejects an answer that is not the agreed shape', async () => {
    vi.spyOn(aureon, 'POST').mockResolvedValue({ data: { text: 'here is your essay' }, response: res(200) } as never)
    await expect(__test.live.suggest(req)).rejects.toMatchObject({ kind: 'invalid' })
  })

  it('times out and can be cancelled', async () => {
    vi.useFakeTimers()
    vi.spyOn(aureon, 'POST').mockImplementation(((_p: string, init: { signal: AbortSignal }) =>
      new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason)))) as never)
    const p = __test.live.suggest(req)
    const check = expect(p).rejects.toMatchObject({ kind: 'timeout' })
    await vi.advanceTimersByTimeAsync(21_000)
    await check
    const c = new AbortController()
    const q = __test.live.suggest(req, c.signal)
    c.abort()
    await expect(q).rejects.toMatchObject({ kind: 'aborted' })
  })

  it('classifies every failure the engine has to handle', () => {
    expect(toWritingError(new ApiError(401, 'x')).kind).toBe('session')
    expect(toWritingError(new ApiError(402, 'x')).kind).toBe('budget')
    expect(toWritingError(new ApiError(503, 'off')).kind).toBe('off')
    expect(toWritingError(new ApiError(504, 'x')).kind).toBe('timeout')
    expect(toWritingError(new ApiError(422, 'x')).kind).toBe('invalid')
    expect(toWritingError(new TypeError('Failed to fetch')).kind).toBe('offline')
    expect(toWritingError(new ApiError(500, 'x')).kind).toBe('server')
  })
})

describe('mock adapter (dev and tests only)', () => {
  it('answers in the contract shape with code point offsets', async () => {
    const out = await __test.mock.suggest({ ...req, segments: [{ id: 's0', text: '🚀 Please reveiw' }] })
    expect(out.suggestions[0]).toMatchObject({ start: 9, end: 15, original: 'reveiw', replacement: 'review' })
  })
})
