/**
 * Phase 2 services (plugins, workflows, observatory) against a fake Aureon: right paths, methods,
 * query strings, bodies and headers. Ids are generated per test run; nothing is a fixed sample.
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
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const page = <T>(items: T[]) => ({ items, total: items.length, limit: 50, offset: 0 })

async function load(adapter = 'aureon') {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', adapter)
  const client = await import('@/api/client')
  client.setCsrf('csrf-test')
  return {
    plugins: (await import('../plugins')).pluginsService,
    workflows: (await import('../workflows')).workflowsService,
    observatory: (await import('../observatory')).observatoryService,
    client,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('plugins service', () => {
  it('reads use GET on the registry paths with the given filters', async () => {
    const s = await load()
    const calls = fakeAureon({
      'GET /api/v1/plugins': () => page([]),
      'GET /api/v1/plugins/discover': () => [],
      'GET /api/v1/plugins/usage': () => [],
      'GET /api/v1/plugins/{plugin_id}': () => ({}),
      'GET /api/v1/plugins/{plugin_id}/versions': () => [],
      'GET /api/v1/plugins/{plugin_id}/versions/{version}': () => ({}),
    })
    await s.plugins.list({ capability: 'text.parse', lifecycle: 'active', limit: 20 })
    await s.plugins.get('p.one')
    await s.plugins.versions('p.one')
    await s.plugins.version('p.one', '1.2.3')
    await s.plugins.discover({ capability: 'text', permission: ['a:read', 'b:read'], include_inactive: true })
    await s.plugins.usage('p.one')
    await s.plugins.usage()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/plugins',
      'GET /api/v1/plugins/p.one',
      'GET /api/v1/plugins/p.one/versions',
      'GET /api/v1/plugins/p.one/versions/1.2.3',
      'GET /api/v1/plugins/discover',
      'GET /api/v1/plugins/usage',
      'GET /api/v1/plugins/usage',
    ])
    expect(Object.fromEntries(calls[0].query)).toEqual({ capability: 'text.parse', lifecycle: 'active', limit: '20' })
    expect(calls[4].query.getAll('permission')).toEqual(['a:read', 'b:read'])
    expect(calls[4].query.get('include_inactive')).toBe('true')
    expect(calls[5].query.get('plugin_id')).toBe('p.one')
    expect([...calls[6].query.keys()]).toEqual([])
    expect(calls.every((c) => c.csrf === null && c.idem === null)).toBe(true)
  })

  it('lifecycle transition POSTs {to, reason} with CSRF; an API refusal becomes ApiError', async () => {
    const s = await load()
    const calls = fakeAureon({
      'POST /api/v1/plugins/{plugin_id}/versions/{version}/lifecycle': () => json({ detail: { code: 'invalid_transition', detail: 'revoked is terminal' } }, 409),
    })
    await expect(s.plugins.transition('p.one', '1.0.0', { to: 'approved', reason: 'tests pass' })).rejects.toMatchObject({ status: 409, code: 'invalid_transition' })
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/v1/plugins/p.one/versions/1.0.0/lifecycle', body: { to: 'approved', reason: 'tests pass' }, csrf: 'csrf-test' })
  })

  it('mock mode invents nothing: reads are null, writes refuse', async () => {
    const s = await load('mock')
    const spy = vi.spyOn(globalThis, 'fetch')
    expect(await s.plugins.list()).toBeNull()
    expect(await s.plugins.usage()).toBeNull()
    await expect(s.plugins.transition('p', '1.0.0', { to: 'active', reason: 'xyz' })).rejects.toMatchObject({ code: 'not_connected' })
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('workflows service', () => {
  it('reads use the workflow paths', async () => {
    const s = await load()
    const calls = fakeAureon({
      'GET /api/v1/workflows': () => page([]),
      'GET /api/v1/workflows/{workflow_id}': () => ({}),
      'GET /api/v1/workflows/{workflow_id}/versions': () => [],
      'GET /api/v1/workflows/{workflow_id}/versions/{version}': () => ({}),
    })
    await s.workflows.list({ limit: 10, offset: 20 })
    await s.workflows.get('wf.a')
    await s.workflows.versions('wf.a')
    await s.workflows.version('wf.a', 3)
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/workflows',
      'GET /api/v1/workflows/wf.a',
      'GET /api/v1/workflows/wf.a/versions',
      'GET /api/v1/workflows/wf.a/versions/3',
    ])
    expect(Object.fromEntries(calls[0].query)).toEqual({ limit: '10', offset: '20' })
  })

  it('one user action = one Idempotency-Key: a retry reuses it, a new action gets a new one', async () => {
    const s = await load()
    let n = 0
    const calls = fakeAureon({
      'POST /api/v1/workflows/{workflow_id}/versions/{version}/runs': (_req, body) => {
        n++
        // first attempt: a transient failure; the retry finds the run the key already made
        if (n === 1) return json({ detail: 'upstream' }, 503)
        return { echo: body }
      },
    })
    const action = s.workflows.prepareRun('wf.a', 2, { inputs: { step1: { q: 'x' } } })
    expect(action.idempotencyKey.length).toBeGreaterThanOrEqual(8)
    expect(action.idempotencyKey.length).toBeLessThanOrEqual(128)
    await expect(action.start()).rejects.toMatchObject({ status: 503 })
    await action.start()
    const again = s.workflows.prepareRun('wf.a', 2)
    await again.start()
    expect(calls.map((c) => c.path)).toEqual(Array(3).fill('/api/v1/workflows/wf.a/versions/2/runs'))
    expect(calls[0].idem).toBe(action.idempotencyKey)
    expect(calls[1].idem).toBe(action.idempotencyKey)
    expect(calls[2].idem).toBe(again.idempotencyKey)
    expect(again.idempotencyKey).not.toBe(action.idempotencyKey)
    expect(calls[0].body).toEqual({ inputs: { step1: { q: 'x' } } })
    expect(calls[2].body).toEqual({ inputs: {} })
    expect(calls.every((c) => c.method === 'POST' && c.csrf === 'csrf-test')).toBe(true)
  })

  it('a 409 idempotency_conflict surfaces with its code', async () => {
    const s = await load()
    fakeAureon({ 'POST /api/v1/workflows/{workflow_id}/versions/{version}/runs': () => json({ detail: { code: 'idempotency_conflict' } }, 409) })
    await expect(s.workflows.prepareRun('wf.a', 1).start()).rejects.toMatchObject({ status: 409, code: 'idempotency_conflict' })
  })
})

describe('observatory service', () => {
  it('every read hits its own path with the given filters', async () => {
    const s = await load()
    const run = crypto.randomUUID()
    const corr = crypto.randomUUID()
    const exe = crypto.randomUUID()
    const calls = fakeAureon({
      'GET /api/v1/observatory/runs': () => page([]),
      'GET /api/v1/observatory/runs/{run_id}': () => ({}),
      'GET /api/v1/observatory/traces/{correlation_id}': () => ({}),
      'GET /api/v1/observatory/executions': () => page([]),
      'GET /api/v1/observatory/executions/{execution_id}': () => ({}),
      'GET /api/v1/observatory/ai-calls': () => page([]),
      'GET /api/v1/observatory/analytics': () => ({}),
    })
    await s.observatory.runs({ status: 'failed', all: true })
    await s.observatory.run(run)
    await s.observatory.trace(corr)
    await s.observatory.executions({ run_id: run, python_only: false })
    await s.observatory.execution(exe)
    await s.observatory.aiCalls({ correlation_id: corr, purpose: 'summarize' })
    await s.observatory.analytics({ workflow_id: 'wf.a' })
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/observatory/runs',
      `GET /api/v1/observatory/runs/${run}`,
      `GET /api/v1/observatory/traces/${corr}`,
      'GET /api/v1/observatory/executions',
      `GET /api/v1/observatory/executions/${exe}`,
      'GET /api/v1/observatory/ai-calls',
      'GET /api/v1/observatory/analytics',
    ])
    expect(Object.fromEntries(calls[0].query)).toEqual({ status: 'failed', all: 'true' })
    expect(Object.fromEntries(calls[3].query)).toEqual({ run_id: run, python_only: 'false' })
    expect(Object.fromEntries(calls[5].query)).toEqual({ correlation_id: corr, purpose: 'summarize' })
    expect(calls[6].query.get('workflow_id')).toBe('wf.a')
  })

  it('a 404 (missing or not yours) rejects with status 404', async () => {
    const s = await load()
    fakeAureon({ 'GET /api/v1/observatory/traces/{correlation_id}': () => json({ detail: { code: 'not_found' } }, 404) })
    await expect(s.observatory.trace(crypto.randomUUID())).rejects.toMatchObject({ status: 404, code: 'not_found' })
  })

  it('mock mode: every read is null', async () => {
    const s = await load('mock')
    expect(await s.observatory.runs()).toBeNull()
    expect(await s.observatory.analytics()).toBeNull()
    expect(await s.workflows.list()).toBeNull()
  })
})
