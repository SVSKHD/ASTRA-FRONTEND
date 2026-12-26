/**
 * Phase 5 observatory reads and the AI switch against a fake Aureon: paths, query strings, the PUT
 * body and CSRF; a route this Aureon lacks becomes "needs a server update"; mock mode is null.
 */
export {}
interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  csrf: string | null
}
type Handler = (body: unknown) => unknown | Response
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

function fakeAureon(routes: Record<string, Handler>) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const text = req.method === 'GET' ? '' : await req.clone().text()
    const body = text ? JSON.parse(text) : undefined
    calls.push({ method: req.method, path: url.pathname, query: url.searchParams, body, csrf: req.headers.get('X-CSRF-Token') })
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === req.method && new RegExp('^' + p.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(url.pathname)
    })
    if (!key) return json({ detail: 'Not Found' }, 404)
    const out = routes[key](body)
    return out instanceof Response ? out : json(out ?? null)
  })
  return calls
}

async function service(adapter = 'aureon') {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', adapter)
  const client = await import('@/api/client')
  client.setCsrf('csrf-test')
  const mod = await import('@/services/observatory')
  return { svc: mod.observatoryService, mod, client }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('Phase 5 observatory service', () => {
  it('reads operations, attention, failures, recommendations and the AI policy with GET', async () => {
    const { svc } = await service()
    const runId = crypto.randomUUID()
    const since = new Date(Date.now() - 864e5).toISOString()
    const calls = fakeAureon({
      'GET /api/v1/observatory/runs/{run_id}/operations': () => ({ operations: [] }),
      'GET /api/v1/observatory/attention': () => [],
      'GET /api/v1/observatory/failures': () => [],
      'GET /api/v1/observatory/recommendations': () => [],
      'GET /api/v1/observatory/workflows/{workflow_id}/ai-policy': () => ({ workflow_id: 'wf.a' }),
    })
    await svc.operations(runId)
    await svc.attention()
    await svc.failures({ since, workflow_id: 'wf.a' })
    await svc.recommendations({ since })
    expect(await svc.aiPolicy('wf.a')).toEqual({ workflow_id: 'wf.a' })
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `GET /api/v1/observatory/runs/${runId}/operations`,
      'GET /api/v1/observatory/attention',
      'GET /api/v1/observatory/failures',
      'GET /api/v1/observatory/recommendations',
      'GET /api/v1/observatory/workflows/wf.a/ai-policy',
    ])
    expect(Object.fromEntries(calls[2].query)).toEqual({ since, workflow_id: 'wf.a' })
    expect(Object.fromEntries(calls[3].query)).toEqual({ since })
  })

  it('switching AI is a PUT with {ai_enabled, reason} and the CSRF header', async () => {
    const { svc } = await service()
    const calls = fakeAureon({ 'PUT /api/v1/observatory/workflows/{workflow_id}/ai-policy': (b) => ({ workflow_id: 'wf.a', ...(b as object) }) })
    await svc.setAiPolicy('wf.a', { ai_enabled: false, reason: '  not needed  ' })
    await svc.setAiPolicy('wf.a', { ai_enabled: true })
    await svc.setAiPolicy('wf.a', { ai_enabled: false, reason: 'x'.repeat(250) })
    expect(calls.map((c) => [c.method, c.path, c.csrf])).toEqual(Array(3).fill(['PUT', '/api/v1/observatory/workflows/wf.a/ai-policy', 'csrf-test']))
    expect(calls[0].body).toEqual({ ai_enabled: false, reason: 'not needed' })
    expect(calls[1].body).toEqual({ ai_enabled: true, reason: '' })
    expect((calls[2].body as { reason: string }).reason).toHaveLength(200)
  })

  it('a route this Aureon lacks is "needs a server update"; Aureon’s own 404 and 403 keep their meaning', async () => {
    const { svc, mod, client } = await service()
    fakeAureon({
      'GET /api/v1/observatory/runs/{run_id}/operations': () => json({ detail: { code: 'run_not_found', detail: 'No such run' } }, 404),
      'PUT /api/v1/observatory/workflows/{workflow_id}/ai-policy': () => json({ detail: { code: 'admin_required', detail: 'admin only' } }, 403),
    })
    const missing = await svc.attention().catch((e) => e)
    expect(missing).toBeInstanceOf(client.ApiError)
    expect([missing.status, missing.code, missing.message]).toEqual([404, 'needs_update', mod.NEEDS_SERVER_UPDATE])
    const gone = await svc.operations(crypto.randomUUID()).catch((e) => e)
    expect([gone.status, gone.code]).toEqual([404, 'run_not_found'])
    const noStore = await svc.storage().catch((e) => e)
    expect([noStore.status, noStore.code]).toEqual([404, 'needs_update'])
    const refused = await svc.setAiPolicy('wf.a', { ai_enabled: false }).catch((e) => e)
    expect([refused.status, refused.code, refused.message]).toEqual([403, 'admin_required', 'Only an admin can switch AI for a workflow.'])
  })

  it('reads the artifact store status with GET', async () => {
    const { svc } = await service()
    const calls = fakeAureon({ 'GET /api/v1/artifact-store/status': () => ({ enabled: false, available: false, code: 'disabled', usage: [] }) })
    expect((await svc.storage())?.code).toBe('disabled')
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/v1/artifact-store/status'])
  })

  it('mock mode has no observatory: every new call answers null and nothing is fetched', async () => {
    const { svc } = await service('mock')
    const f = vi.spyOn(globalThis, 'fetch')
    expect(
      await Promise.all([svc.operations('r'), svc.attention(), svc.failures(), svc.recommendations(), svc.aiPolicy('wf'), svc.setAiPolicy('wf', { ai_enabled: false }), svc.storage()]),
    ).toEqual([null, null, null, null, null, null, null])
    expect(f).not.toHaveBeenCalled()
  })
})
