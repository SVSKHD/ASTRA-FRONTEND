/**
 * Runtime service (/api/v1/runtime, Phase 3 contracts section 8) against a fake Aureon: paths,
 * methods, query strings, bodies, CSRF and Idempotency-Key headers, and error mapping.
 * Ids are generated per test run; nothing is a fixed sample.
 */
export {}
type Handler = (req: Request, body: unknown) => unknown | Response
interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  csrf: string | null
  idem: string | null
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

function fakeAureon(routes: Record<string, Handler>) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const text = req.method === 'GET' ? '' : await req.clone().text()
    const body = text ? JSON.parse(text) : undefined
    calls.push({ method: req.method, path: url.pathname, query: url.searchParams, body, csrf: req.headers.get('X-CSRF-Token'), idem: req.headers.get('Idempotency-Key') })
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === req.method && new RegExp('^' + p.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(url.pathname)
    })
    if (!key) return json({ detail: 'Not Found' }, 404)
    const out = routes[key](req, body)
    return out instanceof Response ? out : json(out ?? null)
  })
  return calls
}

async function load(adapter = 'aureon') {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', adapter)
  const client = await import('@/api/client')
  client.setCsrf('csrf-test')
  const contracts = await import('@/features/observatory/contracts')
  return { rt: (await import('../runtime')).runtimeService, client, contracts }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('runtime service: reads', () => {
  it('GET runs with filters, clamping limit to 100', async () => {
    const { rt } = await load()
    const wf = 'wf.' + crypto.randomUUID().slice(0, 8)
    const calls = fakeAureon({ 'GET /api/v1/runtime/runs': () => ({ items: [], total: 0, limit: 100, offset: 40 }) })
    const out = await rt.runs({ workflow_id: wf, status: 'failed', limit: 500, offset: 40 })
    expect(out).toEqual({ items: [], total: 0, limit: 100, offset: 40 })
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('GET')
    expect(calls[0].path).toBe('/api/v1/runtime/runs')
    expect(Object.fromEntries(calls[0].query)).toEqual({ workflow_id: wf, status: 'failed', limit: '100', offset: '40' })
    expect(calls[0].idem).toBeNull()
  })

  it('GET one run, its events after a cursor (limit ≤ 500) and the workflow graph', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    const calls = fakeAureon({
      'GET /api/v1/runtime/runs/{id}': () => ({ id: runId }),
      'GET /api/v1/runtime/runs/{id}/events': () => ({ items: [], last_id: 41 }),
      'GET /api/v1/runtime/workflows/{w}/versions/{v}/graph': () => ({ nodes: [], edges: [], levels: [], plan_sha256: null }),
    })
    await rt.run(runId)
    const ev = await rt.events(runId, { after_id: 41, limit: 9999 })
    await rt.graph('wf.x', 3)
    expect(ev).toEqual({ items: [], last_id: 41 })
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `GET /api/v1/runtime/runs/${runId}`,
      `GET /api/v1/runtime/runs/${runId}/events`,
      'GET /api/v1/runtime/workflows/wf.x/versions/3/graph',
    ])
    expect(Object.fromEntries(calls[1].query)).toEqual({ after_id: '41', limit: '500' })
  })
})

describe('runtime service: controls', () => {
  it('pause/resume/cancel POST {reason?} with CSRF and a fresh Idempotency-Key each', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    const calls = fakeAureon({ 'POST /api/v1/runtime/runs/{id}/{action}': () => ({ id: runId }) })
    await rt.prepareControl(runId, 'pause').send()
    await rt.prepareControl(runId, 'resume', '   ').send()
    await rt.prepareControl(runId, 'cancel', '  operator stop ').send()
    expect(calls.map((c) => c.path)).toEqual([`/api/v1/runtime/runs/${runId}/pause`, `/api/v1/runtime/runs/${runId}/resume`, `/api/v1/runtime/runs/${runId}/cancel`])
    expect(calls.map((c) => c.body)).toEqual([{}, {}, { reason: 'operator stop' }])
    expect(calls.every((c) => c.method === 'POST' && c.csrf === 'csrf-test')).toBe(true)
    const keys = calls.map((c) => c.idem)
    expect(keys.every((k) => !!k && k.length >= 8 && k.length <= 128)).toBe(true)
    expect(new Set(keys).size).toBe(3)
  })

  it('re-sending one prepared action reuses its key (Aureon applies it once)', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    let n = 0
    const calls = fakeAureon({ 'POST /api/v1/runtime/runs/{id}/cancel': () => (n++ === 0 ? json({ detail: 'busy' }, 503) : { id: runId }) })
    const p = rt.prepareControl(runId, 'cancel')
    await expect(p.send()).rejects.toMatchObject({ status: 503 })
    await p.send()
    expect(calls).toHaveLength(2)
    expect(calls[0].idem).toBe(p.idempotencyKey)
    expect(calls[1].idem).toBe(p.idempotencyKey)
  })

  it('retry sends step_keys only when some are chosen, and always an explicit paused', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    const calls = fakeAureon({ 'POST /api/v1/runtime/runs/{id}/retry': () => ({ id: runId }) })
    await rt.prepareRetry(runId).send()
    await rt.prepareRetry(runId, []).send()
    await rt.prepareRetry(runId, ['fetch', 'score']).send()
    await rt.prepareRetry(runId, undefined, true).send()
    expect(calls.map((c) => c.body)).toEqual([
      { paused: false },
      { paused: false },
      { step_keys: ['fetch', 'score'], paused: false },
      { paused: true },
    ])
    expect(calls.every((c) => c.path === `/api/v1/runtime/runs/${runId}/retry` && !!c.idem)).toBe(true)
  })

  it('reconcile POSTs {decision, note?} to the step', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    const stepId = crypto.randomUUID()
    const calls = fakeAureon({ 'POST /api/v1/runtime/runs/{id}/steps/{s}/reconcile': () => ({ id: runId }) })
    await rt.prepareReconcile(runId, stepId, 'done').send()
    await rt.prepareReconcile(runId, stepId, 'not_done', ' checked the broker ').send()
    expect(calls.map((c) => c.path)).toEqual([`/api/v1/runtime/runs/${runId}/steps/${stepId}/reconcile`, `/api/v1/runtime/runs/${runId}/steps/${stepId}/reconcile`])
    expect(calls.map((c) => c.body)).toEqual([{ decision: 'done' }, { decision: 'not_done', note: 'checked the broker' }])
    expect(calls.every((c) => c.csrf === 'csrf-test' && !!c.idem)).toBe(true)
  })
})

describe('runtime service: errors', () => {
  it('maps Aureon errors to load states (status + detail.code)', async () => {
    const { rt, contracts } = await load()
    const runId = crypto.randomUUID()
    fakeAureon({
      'POST /api/v1/runtime/runs/{id}/pause': () => json({ detail: { code: 'run_terminal', detail: 'The run already ended' } }, 409),
      'POST /api/v1/runtime/runs/{id}/steps/{s}/reconcile': () => json({ detail: 'admin only' }, 403),
      'GET /api/v1/runtime/runs/{id}': () => json({ detail: 'Not Found' }, 404),
    })
    const e1 = await rt.prepareControl(runId, 'pause').send().catch((e) => e)
    expect(contracts.toErrorState(e1)).toMatchObject({ status: 'error', code: 'conflict', apiCode: 'run_terminal', message: 'The run already ended', retryable: false, httpStatus: 409 })
    const e2 = await rt.prepareReconcile(runId, crypto.randomUUID(), 'done').send().catch((e) => e)
    expect(contracts.toErrorState(e2)).toMatchObject({ code: 'forbidden', httpStatus: 403 })
    const e3 = await rt.run(runId).catch((e) => e)
    expect(contracts.toErrorState(e3)).toMatchObject({ code: 'not_found', httpStatus: 404 })
  })

  it.each([
    ['task_finished', 409, 'pause', /already finished/],
    ['not_retryable', 409, 'retry', /failed or cancelled run/],
    ['sequential_run', 409, 'retry', /sequential \(legacy\) run/],
    ['idempotency_conflict', 409, 'cancel', /different request/],
    ['not_uncertain', 409, 'reconcile', /no longer uncertain/],
    ['admin_required', 403, 'reconcile', /Only an admin/],
    ['unknown_step_key', 422, 'retry', /no step with that key/],
  ] as const)('%s (%i) becomes a plain message, keeping status and code', async (code, status, action, text) => {
    const { rt, contracts } = await load()
    const runId = crypto.randomUUID()
    fakeAureon({ 'POST /api/v1/runtime/runs/{id}/{action}': () => json({ detail: { code, detail: 'raw' } }, status), 'POST /api/v1/runtime/runs/{id}/steps/{s}/reconcile': () => json({ detail: { code } }, status) })
    const p =
      action === 'retry' ? rt.prepareRetry(runId) : action === 'reconcile' ? rt.prepareReconcile(runId, crypto.randomUUID(), 'done') : rt.prepareControl(runId, action)
    const e = await p.send().catch((x) => x)
    const st = contracts.toErrorState(e)
    expect(st).toMatchObject({ status: 'error', httpStatus: status, apiCode: code, retryable: false })
    expect((st as { message: string }).message).toMatch(text)
  })

  it('a replay (200, Idempotent-Replayed: true) is a success flagged as replayed', async () => {
    const { rt } = await load()
    const runId = crypto.randomUUID()
    let n = 0
    const calls = fakeAureon({
      'POST /api/v1/runtime/runs/{id}/pause': () =>
        n++ === 0 ? json({ id: runId, paused: true }) : new Response(JSON.stringify({ id: runId, paused: true }), { status: 200, headers: { 'Content-Type': 'application/json', 'Idempotent-Replayed': 'true' } }),
    })
    const p = rt.prepareControl(runId, 'pause')
    expect(await p.send()).toEqual({ run: { id: runId, paused: true }, replayed: false })
    expect(await p.send()).toEqual({ run: { id: runId, paused: true }, replayed: true })
    expect(calls[0].idem).toBe(calls[1].idem)
  })

  it('mock mode: reads are "not connected" (null), controls refuse, nothing is fetched', async () => {
    const { rt, contracts } = await load('mock')
    const spy = vi.spyOn(globalThis, 'fetch')
    expect(await rt.runs()).toBeNull()
    expect(await rt.run('x')).toBeNull()
    expect(await rt.events('x')).toBeNull()
    expect(await rt.graph('x', 1)).toBeNull()
    const e = await rt.prepareControl('x', 'cancel').send().catch((x) => x)
    expect(contracts.toErrorState(e)).toMatchObject({ code: 'not_connected' })
    await expect(rt.prepareRetry('x').send()).rejects.toMatchObject({ code: 'not_connected' })
    await expect(rt.prepareReconcile('x', 'y', 'done').send()).rejects.toMatchObject({ code: 'not_connected' })
    expect(spy).not.toHaveBeenCalled()
  })
})
