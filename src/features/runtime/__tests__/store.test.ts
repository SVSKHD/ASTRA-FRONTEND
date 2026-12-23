/**
 * Runtime store against a fake Aureon: incremental trace merge by after_id, polling that stops
 * on a terminal run, backs off when quiet or failing, pauses while the tab is hidden, and
 * controls that send one Idempotency-Key per action. Ids are generated per run.
 */
import { createPinia, setActivePinia } from 'pinia'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

interface Seen {
  method: string
  path: string
  query: Record<string, string>
  at: number
  idem: string | null
}

const RUN = crypto.randomUUID()
const TASK = crypto.randomUUID()

function ev(id: number, event = 'step_claimed') {
  return {
    id, event, actor: 'worker', correlation_id: null, created_at: new Date(1_800_000_000_000 + id * 1000).toISOString(), detail: {},
    duration_ms: null, event_uuid: crypto.randomUUID(), execution_id: null, parent_event_uuid: null, plugin_id: null, plugin_version: null,
    status: null, step_id: null, task_id: TASK,
  }
}
function detail(status: string, extra: Record<string, unknown> = {}) {
  return {
    id: RUN, workflow_id: 'wf.' + RUN.slice(0, 6), workflow_version: 1, title: 'Run', status, paused: false, cancel_requested: false, engine: 'graph',
    python_only: true, created_at: new Date(1_800_000_000_000).toISOString(), finished_at: null, step_counts: {}, ai_calls: 0, ai_tokens: 0,
    budget: null, budget_used: null, steps: [], edges: [], correlation_id: null, ...extra,
  }
}

let visibility: 'visible' | 'hidden' = 'visible'
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })

async function boot(routes: { detail: () => unknown; events: (after: number | null) => unknown; post?: (path: string) => unknown }) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  const seen: Seen[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    seen.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), at: Date.now(), idem: req.headers.get('Idempotency-Key') })
    const out =
      req.method === 'POST'
        ? routes.post?.(url.pathname)
        : url.pathname.endsWith('/events')
          ? routes.events(url.searchParams.has('after_id') ? Number(url.searchParams.get('after_id')) : null)
          : url.pathname.includes('/graph')
            ? json({ detail: 'Not Found' }, 404)
            : routes.detail()
    return out instanceof Response ? out : json(out)
  })
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  setActivePinia(createPinia())
  const mod = await import('../store')
  return { rt: mod.useRuntime(), mod, seen, events: () => seen.filter((s) => s.path.endsWith('/events')) }
}

afterEach(() => {
  visibility = 'visible'
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('mergeEvents', () => {
  it('adds only unseen ids, keeps id order and caps the list', async () => {
    const { mergeEvents } = await import('../store')
    const a = mergeEvents([], [ev(3), ev(1)])
    expect(a.list.map((e) => e.id)).toEqual([1, 3])
    expect(a.added).toBe(2)
    const b = mergeEvents(a.list, [ev(3), ev(2), ev(2)])
    expect(b.list.map((e) => e.id)).toEqual([1, 2, 3])
    expect(b.added).toBe(1)
    const c = mergeEvents(b.list, [ev(3)])
    expect(c.added).toBe(0)
    expect(c.list).toBe(b.list)
    expect(mergeEvents(b.list, [ev(4), ev(5)], 3).list.map((e) => e.id)).toEqual([3, 4, 5])
  })
})

describe('live status polling', () => {
  it('merges incrementally with after_id and stops once the run is terminal', async () => {
    let status = 'running'
    const { rt, events } = await boot({
      detail: () => detail(status),
      events: (after) => {
        if (after === null) return { items: [ev(1), ev(2)], last_id: 2 }
        if (after === 2) {
          status = 'succeeded'
          return { items: [ev(2), ev(3, 'task_succeeded')], last_id: 3 }
        }
        return { items: [], last_id: after }
      },
    })
    await rt.openRun(RUN)
    expect(rt.events.map((e) => e.id)).toEqual([1, 2])
    expect(rt.poll.active).toBe(true)
    await vi.advanceTimersByTimeAsync(2_100)
    expect(rt.events.map((e) => e.id)).toEqual([1, 2, 3])
    expect(rt.run?.status).toBe('succeeded')
    expect(rt.terminal).toBe(true)
    expect(rt.poll.active).toBe(false)
    // first read without a cursor, then after_id=2, then the final drain after_id=3
    expect(events().map((s) => s.query.after_id ?? null)).toEqual([null, '2', '3'])
    const n = events().length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(events().length).toBe(n)
  })

  it('a run that already ended is read once and never polled', async () => {
    const { rt, seen } = await boot({ detail: () => detail('failed'), events: (a) => (a === null ? { items: [ev(1)], last_id: 1 } : { items: [], last_id: a }) })
    await rt.openRun(RUN)
    expect(rt.poll.active).toBe(false)
    const n = seen.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(seen.length).toBe(n)
  })

  it('backs off while nothing changes, capped, and resets when events arrive', async () => {
    const { rt, mod, events } = await boot({ detail: () => detail('running'), events: (a) => ({ items: [], last_id: a }) })
    await rt.openRun(RUN)
    await vi.advanceTimersByTimeAsync(120_000)
    const at = events().map((s) => s.at)
    const gaps = at.slice(1).map((t, i) => t - at[i])
    expect(gaps[0]).toBe(mod.POLL_BASE_MS)
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1])
    expect(Math.max(...gaps)).toBe(mod.POLL_MAX_MS)
    expect(gaps[1]).toBeGreaterThan(gaps[0])
    rt.closeRun()
  })

  it('errors back off exponentially; a non-retryable error stops polling', async () => {
    let n = 0
    const { rt, mod, events } = await boot({
      detail: () => detail('running'),
      events: (a) => {
        if (a === null) return { items: [ev(1)], last_id: 1 }
        n++
        return n <= 2 ? json({ detail: 'boom' }, 500) : json({ detail: 'Not Found' }, 404)
      },
    })
    await rt.openRun(RUN)
    await vi.advanceTimersByTimeAsync(mod.POLL_BASE_MS + 10)
    expect(rt.poll.error).toMatchObject({ code: 'server' })
    expect(rt.poll.delay).toBe(mod.POLL_BASE_MS * 2)
    await vi.advanceTimersByTimeAsync(mod.POLL_BASE_MS * 2 + 10)
    expect(rt.poll.delay).toBe(mod.POLL_BASE_MS * 4)
    await vi.advanceTimersByTimeAsync(mod.POLL_BASE_MS * 4 + 10)
    expect(rt.poll.error).toMatchObject({ code: 'not_found' })
    expect(rt.poll.active).toBe(false)
    const k = events().length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(events().length).toBe(k)
  })

  it('pauses while the tab is hidden and polls at once when it is visible again', async () => {
    const { rt, events } = await boot({ detail: () => detail('running'), events: (a) => ({ items: [], last_id: a ?? 0 }) })
    await rt.openRun(RUN)
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(rt.poll.hidden).toBe(true)
    const n = events().length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(events().length).toBe(n)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(5)
    expect(events().length).toBe(n + 1)
    expect(rt.poll.hidden).toBe(false)
    rt.closeRun()
  })

  it('closing the run stops polling', async () => {
    const { rt, events } = await boot({ detail: () => detail('running'), events: (a) => ({ items: [], last_id: a ?? 0 }) })
    await rt.openRun(RUN)
    rt.closeRun()
    const n = events().length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(events().length).toBe(n)
    expect(rt.events).toEqual([])
  })
})

describe('controls', () => {
  it('cancel replaces the detail with Aureon’s answer and keeps one key per action', async () => {
    let status = 'running'
    const { rt, seen } = await boot({
      detail: () => detail(status),
      events: (a) => ({ items: [], last_id: a ?? 0 }),
      post: (p) => {
        if (p.endsWith('/cancel')) {
          status = 'cancelled'
          return detail('cancelled', { cancel_requested: true })
        }
        return json({ detail: 'nope' }, 409)
      },
    })
    await rt.openRun(RUN)
    expect(await rt.control('cancel', 'stop it')).toBe(true)
    expect(rt.run?.status).toBe('cancelled')
    await vi.advanceTimersByTimeAsync(10)
    expect(rt.poll.active).toBe(false)
    expect(await rt.control('pause')).toBe(false)
    expect(rt.action?.error).toMatchObject({ code: 'conflict' })
    const posts = seen.filter((s) => s.method === 'POST')
    expect(posts.map((s) => s.path)).toEqual([`/api/v1/runtime/runs/${RUN}/cancel`, `/api/v1/runtime/runs/${RUN}/pause`])
    expect(posts[0].idem).not.toBe(posts[1].idem)
  })

  it('resend repeats the failed action with the same Idempotency-Key', async () => {
    let n = 0
    const { rt, seen } = await boot({
      detail: () => detail('running'),
      events: (a) => ({ items: [], last_id: a ?? 0 }),
      post: () => (n++ === 0 ? json({ detail: 'down' }, 503) : detail('running', { paused: true })),
    })
    await rt.openRun(RUN)
    expect(await rt.control('pause')).toBe(false)
    expect(rt.action?.error).toMatchObject({ code: 'server', retryable: true })
    expect(await rt.resend()).toBe(true)
    expect(rt.run?.paused).toBe(true)
    const posts = seen.filter((s) => s.method === 'POST')
    expect(posts).toHaveLength(2)
    expect(posts[0].idem).toBe(posts[1].idem)
    rt.closeRun()
  })
})

describe('one key per user action', () => {
  it('pressing the same control again after a retryable failure reuses its key; after a refusal it is a new action', async () => {
    let n = 0
    const { rt, seen } = await boot({
      detail: () => detail('running'),
      events: (a) => ({ items: [], last_id: a ?? 0 }),
      post: () => {
        n++
        if (n === 1) return json({ detail: 'down' }, 503)
        if (n === 2) return json({ detail: { code: 'task_finished', detail: 'raw' } }, 409)
        return detail('running', { paused: true })
      },
    })
    await rt.openRun(RUN)
    expect(await rt.control('pause')).toBe(false) // 503
    expect(await rt.control('pause')).toBe(false) // same click again → same key; 409
    expect(rt.action?.error).toMatchObject({ code: 'conflict', apiCode: 'task_finished', retryable: false })
    expect(rt.action?.error?.message).toMatch(/already finished/)
    expect(await rt.control('pause')).toBe(true) // after a refusal → a new action
    const keys = seen.filter((s) => s.method === 'POST').map((s) => s.idem)
    expect(keys).toHaveLength(3)
    expect(keys[0]).toBe(keys[1])
    expect(keys[2]).not.toBe(keys[1])
    rt.closeRun()
  })

  it('different inputs after a failure are a new action with a new key', async () => {
    let n = 0
    const { rt, seen } = await boot({
      detail: () => detail('running'),
      events: (a) => ({ items: [], last_id: a ?? 0 }),
      post: () => (n++ === 0 ? json({ detail: 'down' }, 503) : detail('cancelled')),
    })
    await rt.openRun(RUN)
    expect(await rt.control('cancel', 'first reason')).toBe(false)
    expect(await rt.control('cancel', 'another reason')).toBe(true)
    const keys = seen.filter((s) => s.method === 'POST').map((s) => s.idem)
    expect(keys[0]).not.toBe(keys[1])
  })

  it('a replayed answer is a success with a notice, and the detail is Aureon’s', async () => {
    const { rt } = await boot({
      detail: () => detail('running'),
      events: (a) => ({ items: [], last_id: a ?? 0 }),
      post: () => new Response(JSON.stringify(detail('running', { paused: true })), { status: 200, headers: { 'Content-Type': 'application/json', 'Idempotent-Replayed': 'true' } }),
    })
    await rt.openRun(RUN)
    expect(await rt.control('pause')).toBe(true)
    expect(rt.run?.paused).toBe(true)
    expect(rt.action).toBeNull()
    expect(rt.notice).toMatch(/already applied this pause/)
    rt.closeRun()
    expect(rt.notice).toBeNull()
  })
})

describe('run history', () => {
  it('filters by workflow and status and pages by 20', async () => {
    const { rt, mod, seen } = await boot({ detail: () => detail('running'), events: () => ({ items: [], last_id: 0 }) })
    ;(globalThis.fetch as unknown as { mockImplementation: (f: (i: RequestInfo) => Promise<Response>) => void }).mockImplementation(async (input) => {
      const url = new URL((input as Request).url)
      seen.push({ method: 'GET', path: url.pathname, query: Object.fromEntries(url.searchParams), at: Date.now(), idem: null })
      return json({ items: [detail('failed')], total: 45, limit: 20, offset: Number(url.searchParams.get('offset')) })
    })
    await rt.setWorkflow('wf.one')
    await rt.setStatus('failed')
    await rt.page(1)
    await rt.page(1)
    await rt.page(1) // past the end: no request
    const q = seen.filter((s) => s.path === '/api/v1/runtime/runs').map((s) => s.query)
    expect(q).toEqual([
      { limit: String(mod.RUNS_PAGE), offset: '0', workflow_id: 'wf.one' },
      { limit: '20', offset: '0', workflow_id: 'wf.one', status: 'failed' },
      { limit: '20', offset: '20', workflow_id: 'wf.one', status: 'failed' },
      { limit: '20', offset: '40', workflow_id: 'wf.one', status: 'failed' },
    ])
    expect(rt.runs.status).toBe('ready')
  })
})
