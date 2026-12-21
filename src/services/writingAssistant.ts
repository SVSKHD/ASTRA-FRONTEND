/**
 * Writing assistant service: Aureon's writing endpoint (docs/writing-assistant-api.md), which
 * runs Claude through Aureon's gateway with no tools and no conversation. The browser only ever
 * talks to Aureon, over the session cookie with the CSRF header (the shared `aureon` client),
 * and signing out cancels every request in flight (abortSession).
 *
 * The endpoint is not in Aureon's OpenAPI document yet, so the call goes through the client
 * without a typed path; its response is validated here and again per suggestion (validate.ts).
 * The mock adapter (dev and tests only, never production) answers from a small typo list.
 */
import { ApiError, aureon, mockDelay, useMockAdapters } from '@/api/client'
import { parseResponse } from '@/features/writing-assistant/validate'
import { WritingError, type SuggestRequest, type SuggestResponse, type WritingConfig } from '@/features/writing-assistant/types'

export interface WritingService {
  config(signal?: AbortSignal): Promise<WritingConfig>
  suggest(req: SuggestRequest, signal?: AbortSignal): Promise<SuggestResponse>
}

const TIMEOUT_MS = 20_000
type Untyped = {
  GET(path: string, init?: Record<string, unknown>): Promise<{ data?: unknown; error?: unknown; response: Response }>
  POST(path: string, init?: Record<string, unknown>): Promise<{ data?: unknown; error?: unknown; response: Response }>
}
const client = aureon as unknown as Untyped

/** A timeout that also follows the caller's signal. */
function withTimeout(signal: AbortSignal | undefined, ms: number) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(new DOMException('timeout', 'TimeoutError')), ms)
  const on = () => c.abort(signal!.reason)
  if (signal) signal.aborted ? on() : signal.addEventListener('abort', on, { once: true })
  return { signal: c.signal, done: () => (clearTimeout(t), signal?.removeEventListener('abort', on)) }
}

/** Any failure → one of the kinds the engine knows how to handle. */
export function toWritingError(e: unknown, signal?: AbortSignal): WritingError {
  if (e instanceof WritingError) return e
  const name = (e as { name?: string })?.name
  if (name === 'TimeoutError' || (signal?.aborted && (signal.reason as { name?: string })?.name === 'TimeoutError')) return new WritingError('timeout', 'The writing check took too long')
  if (name === 'AbortError' || signal?.aborted) return new WritingError('aborted', 'Cancelled')
  if (e instanceof ApiError) {
    const s = e.status
    if (s === 401) return new WritingError('session', 'Sign in again to use the writing assistant')
    if (s === 402) return new WritingError('budget', 'The AI budget on Aureon is used up')
    if (s === 404) return new WritingError('unsupported', 'Not available on this Aureon server yet')
    if (s === 429) return new WritingError('rate', 'Too many checks for now', (e.retryAfter ?? 20) * 1000)
    if (s === 503) return new WritingError('off', e.message || 'Turned off on the Aureon server')
    if (s === 504) return new WritingError('timeout', 'The writing check took too long')
    if (s === 413 || s === 422) return new WritingError('invalid', e.message || 'Aureon could not check this text')
    if (s === 0) return new WritingError('offline', 'Aureon is not reachable')
    return new WritingError('server', e.message || 'Aureon could not check this text')
  }
  if (e instanceof TypeError) return new WritingError('offline', 'Aureon is not reachable')
  return new WritingError('server', (e as Error)?.message || 'Aureon could not check this text')
}

function unwrap(r: { data?: unknown; error?: unknown; response: Response }): unknown {
  if (r.error !== undefined || !r.response.ok) {
    const d = (r.error as { detail?: { code?: string; message?: string } | string })?.detail
    const msg = typeof d === 'string' ? d : d?.message || ''
    const ra = Number(r.response.headers.get('retry-after'))
    throw new ApiError(r.response.status, msg, typeof d === 'object' ? d?.code : undefined, Number.isFinite(ra) && ra > 0 ? ra : undefined)
  }
  return r.data
}

const live: WritingService = {
  async config(signal) {
    const t = withTimeout(signal, 8000)
    try {
      const d = unwrap(await client.GET('/api/v1/writing/config', { signal: t.signal })) as Record<string, unknown>
      const enabled = d?.enabled === true
      return {
        state: enabled ? 'ready' : 'off',
        provider: typeof d?.provider === 'string' ? d.provider : '',
        model: typeof d?.model === 'string' ? d.model : '',
        maxChars: Math.min(20_000, Math.max(200, Number(d?.max_chars) || 4000)),
        maxSegments: Math.min(20, Math.max(1, Number(d?.max_segments) || 6)),
        reason: typeof d?.reason === 'string' ? d.reason : '',
      }
    } catch (e) {
      throw toWritingError(e, t.signal)
    } finally {
      t.done()
    }
  },
  async suggest(req, signal) {
    const t = withTimeout(signal, TIMEOUT_MS)
    try {
      const d = unwrap(await client.POST('/api/v1/writing/suggest', { body: req, signal: t.signal }))
      try {
        return parseResponse(d)
      } catch {
        throw new WritingError('invalid', 'Aureon sent an answer Astra could not read')
      }
    } catch (e) {
      throw toWritingError(e, t.signal)
    } finally {
      t.done()
    }
  },
}

/* ---------- mock adapter: development and tests only ---------- */
const TYPOS: Record<string, string> = {
  reveiw: 'review', intergration: 'integration', recieve: 'receive', teh: 'the', seperate: 'separate', definately: 'definitely',
  occured: 'occurred', untill: 'until', wich: 'which', enviroment: 'environment', tommorow: 'tomorrow', acheive: 'achieve', adress: 'address',
}
function cpIndex(s: string, u: number) {
  return [...s.slice(0, u)].length
}
const mock: WritingService = {
  async config() {
    await mockDelay(60)
    return { state: 'ready', provider: 'mock', model: 'mock-writing', maxChars: 4000, maxSegments: 6, reason: '' }
  },
  async suggest(req, signal) {
    await mockDelay(120)
    if (signal?.aborted) throw new WritingError('aborted', 'Cancelled')
    const suggestions: SuggestResponse['suggestions'] = []
    for (const seg of req.segments) {
      if (req.mode === 'rewrite') {
        const t = seg.text
        const out =
          req.action === 'concise' ? t.replace(/\b(really|very|just|actually|basically)\s+/gi, '')
          : req.action === 'professional' ? t.replace(/\bgonna\b/gi, 'going to').replace(/\bwanna\b/gi, 'want to').replace(/\bpls\b/gi, 'please')
          : t
        if (out !== t) suggestions.push({ segment: seg.id, start: 0, end: [...t].length, original: t, replacement: out, category: 'rewrite', explanation: 'Rewritten as asked' })
        continue
      }
      for (const m of seg.text.matchAll(/[\p{L}']+/gu)) {
        const w = m[0]
        const fix = TYPOS[w.toLowerCase()]
        if (!fix) continue
        const rep = w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix
        suggestions.push({ segment: seg.id, start: cpIndex(seg.text, m.index!), end: cpIndex(seg.text, m.index! + w.length), original: w, replacement: rep, category: 'spelling', explanation: 'Spelling' })
      }
      if (req.kinds.includes('grammar')) {
        for (const m of seg.text.matchAll(/(^|\s)i(\s|$)/g)) {
          const at = m.index! + m[1].length
          suggestions.push({ segment: seg.id, start: cpIndex(seg.text, at), end: cpIndex(seg.text, at + 1), original: 'i', replacement: 'I', category: 'capitalization', explanation: '"I" is always capitalised' })
        }
      }
    }
    return { provider: 'mock', model: 'mock-writing', suggestions }
  },
}

export const writingService: WritingService = useMockAdapters() ? mock : live
export const __test = { live, mock }
