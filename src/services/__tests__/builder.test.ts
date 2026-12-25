/**
 * Agent Builder service (/api/v1/builder, Phase 4) against a fake Aureon: paths, methods, bodies,
 * CSRF and Idempotency-Key headers (one key per action, the same key on re-send), replay, error
 * mapping (builder_disabled, ai_refused, admin_required, 404). Ids are generated per run.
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
    calls.push({ method: req.method, path: url.pathname, query: url.searchParams, body: text ? JSON.parse(text) : undefined, csrf: req.headers.get('X-CSRF-Token'), idem: req.headers.get('Idempotency-Key') })
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === req.method && new RegExp('^' + p.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(url.pathname)
    })
    if (!key) return json({ detail: 'Not Found' }, 404)
    const out = routes[key](req, calls.at(-1)!.body)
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
  const mod = await import('../builder')
  return { svc: mod.builderService, mod, client, contracts }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('builder service: reads', () => {
  it('GET status, capabilities with q, history (limit clamped to 200), one requirement, proposal, plugin proposal, usage', async () => {
    const { svc } = await load()
    const rid = crypto.randomUUID()
    const pid = crypto.randomUUID()
    const ppid = crypto.randomUUID()
    const calls = fakeAureon({
      'GET /api/v1/builder/status': () => ({ enabled: true }),
      'GET /api/v1/builder/capabilities': () => ({ resolution: { outcome: 'compose' } }),
      'GET /api/v1/builder/requirements': () => ({ items: [], total: 0, limit: 200, offset: 0 }),
      'GET /api/v1/builder/requirements/{id}': () => ({ id: rid }),
      'GET /api/v1/builder/proposals/{id}': () => ({ id: pid }),
      'GET /api/v1/builder/plugin-proposals/{id}': () => ({ id: ppid }),
      'GET /api/v1/builder/usage': () => ({ runs_counted: 0 }),
    })
    expect(svc.mock).toBe(false)
    await svc.status()
    await svc.capabilities('compare prices')
    await svc.requirements({ limit: 999, offset: 20 })
    expect(await svc.requirement(rid)).toEqual({ id: rid })
    expect(await svc.proposal(pid)).toEqual({ id: pid })
    expect(await svc.pluginProposal(ppid)).toEqual({ id: ppid })
    await svc.usage()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/builder/status',
      'GET /api/v1/builder/capabilities',
      'GET /api/v1/builder/requirements',
      `GET /api/v1/builder/requirements/${rid}`,
      `GET /api/v1/builder/proposals/${pid}`,
      `GET /api/v1/builder/plugin-proposals/${ppid}`,
      'GET /api/v1/builder/usage',
    ])
    expect(calls[1].query.get('q')).toBe('compare prices')
    expect(Object.fromEntries(calls[2].query)).toEqual({ limit: '200', offset: '20' })
    expect(calls.every((c) => c.idem === null)).toBe(true)
  })

  it('404 for another account’s row keeps its status and code, with plain text', async () => {
    const { svc, client, contracts } = await load()
    fakeAureon({ 'GET /api/v1/builder/requirements/{id}': () => json({ detail: { code: 'not_found', message: 'requirement not found' } }, 404) })
    const e = await svc.requirement(crypto.randomUUID()).catch((x) => x)
    expect(e).toBeInstanceOf(client.ApiError)
    expect(e.status).toBe(404)
    expect(e.code).toBe('not_found')
    expect(contracts.toErrorState(e)).toMatchObject({ status: 'error', code: 'not_found', apiCode: 'not_found', retryable: false })
  })

  it('503 builder_disabled is reported as such', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { svc } = await load()
      fakeAureon({ 'GET /api/v1/builder/requirements': () => json({ detail: { code: 'builder_disabled', message: 'the Agent Builder is not enabled' } }, 503) })
      const p = svc.requirements().catch((x) => x)
      await vi.runAllTimersAsync()
      const e = await p
      expect(e.status).toBe(503)
      expect(e.code).toBe('builder_disabled')
      expect(e.message).toMatch(/switched off/)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('builder service: writes', () => {
  it('each POST carries CSRF and its own Idempotency-Key; bodies follow the contract', async () => {
    const { svc } = await load()
    const rid = crypto.randomUUID()
    const pid = crypto.randomUUID()
    const ppid = crypto.randomUUID()
    const calls = fakeAureon({
      'POST /api/v1/builder/requirements': () => json({ id: rid, created: true }, 201),
      'POST /api/v1/builder/requirements/{id}/proposals': () => json({ id: pid, created: true }, 201),
      'POST /api/v1/builder/proposals/{id}/revisions': () => json({ id: pid, created: true }, 201),
      'POST /api/v1/builder/proposals/{id}/submit': () => ({ proposal_id: pid, status: 'submitted', approval_status: 'pending' }),
      'POST /api/v1/builder/requirements/{id}/gaps/{gap}/spec': () => json({ id: ppid, created: true }, 201),
      'POST /api/v1/builder/plugin-proposals/{id}/generate': () => ({ id: ppid, created: true }),
      'POST /api/v1/builder/plugin-proposals/{id}/register': () => ({ id: ppid, created: true }),
    })
    await svc.prepareRequirement({ text: 'compare', params: { n: 2 }, ai_mode: 'off' }).send()
    await svc.prepareProposal(rid, { mode: 'reuse', workflow_id: 'wf.x', workflow_version: 3, params: {} }).send()
    await svc.prepareRevision(pid, { patch: { set: [{ step: 'a', path: 'config.k', value: 1 }] }, note: 'n' }).send()
    const sub = await svc.prepareSubmit(pid).send()
    await svc.prepareSpec(rid, 'text_sentiment').send()
    await svc.prepareGenerate(ppid).send()
    await svc.prepareRegister(ppid).send()
    expect(sub.data).toMatchObject({ approval_status: 'pending' })
    expect(calls.map((c) => c.path)).toEqual([
      '/api/v1/builder/requirements',
      `/api/v1/builder/requirements/${rid}/proposals`,
      `/api/v1/builder/proposals/${pid}/revisions`,
      `/api/v1/builder/proposals/${pid}/submit`,
      `/api/v1/builder/requirements/${rid}/gaps/text_sentiment/spec`,
      `/api/v1/builder/plugin-proposals/${ppid}/generate`,
      `/api/v1/builder/plugin-proposals/${ppid}/register`,
    ])
    expect(calls.every((c) => c.method === 'POST' && c.csrf === 'csrf-test')).toBe(true)
    const keys = calls.map((c) => c.idem!)
    expect(new Set(keys).size).toBe(keys.length)
    for (const k of keys) expect(k.length >= 8 && k.length <= 128).toBe(true)
    expect(calls[0].body).toEqual({ text: 'compare', params: { n: 2 }, ai_mode: 'off' })
    expect(calls[1].body).toEqual({ mode: 'reuse', workflow_id: 'wf.x', workflow_version: 3, params: {} })
    expect(calls[2].body).toEqual({ patch: { set: [{ step: 'a', path: 'config.k', value: 1 }] }, note: 'n' })
    expect(calls[4].body).toEqual({ overrides: {} })
  })

  it('re-sending a prepared action reuses its key; a replay (created: false) is a success', async () => {
    const { svc } = await load()
    let n = 0
    const calls = fakeAureon({
      'POST /api/v1/builder/requirements': () => (++n === 1 ? json({ detail: { code: 'server_error' } }, 502) : json({ id: crypto.randomUUID(), created: false }, 200)),
    })
    const prep = svc.prepareRequirement({ text: 'x', params: {}, ai_mode: 'off' })
    await expect(prep.send()).rejects.toMatchObject({ status: 502 })
    const out = await prep.send()
    expect(out.replayed).toBe(true)
    expect(calls).toHaveLength(2)
    expect(calls[0].idem).toBe(prep.idempotencyKey)
    expect(calls[1].idem).toBe(prep.idempotencyKey)
  })

  it('refusals keep status and code and read plainly; an AI refusal keeps Aureon’s reason', async () => {
    const { svc } = await load()
    fakeAureon({
      'POST /api/v1/builder/requirements/{id}/proposals': () => json({ detail: { code: 'ai_refused', message: 'no model call: request_ai_off' } }, 409),
      'POST /api/v1/builder/plugin-proposals/{id}/register': () => json({ detail: { code: 'admin_required', message: 'only an admin registers a generated plugin' } }, 403),
    })
    const a = await svc.prepareProposal(crypto.randomUUID(), { mode: 'ai', params: {} }).send().catch((x) => x)
    expect(a).toMatchObject({ status: 409, code: 'ai_refused' })
    expect(a.message).toMatch(/AI was not used/)
    expect(a.message).toMatch(/request_ai_off/)
    const r = await svc.prepareRegister(crypto.randomUUID()).send().catch((x) => x)
    expect(r).toMatchObject({ status: 403, code: 'admin_required' })
  })
})

describe('builder service: mock adapter', () => {
  it('is flagged as mock, never fetches, and labels its data as mock', async () => {
    const { svc } = await load('mock')
    const spy = vi.spyOn(globalThis, 'fetch')
    expect(svc.mock).toBe(true)
    const st = await svc.status()
    expect(st?.sandbox.reason).toMatch(/^Mock/)
    const req = (await svc.prepareRequirement({ text: 'weekly sentiment of reviews', params: {}, ai_mode: 'off' }).send()).data
    expect(req.resolution.ai).toMatchObject({ needed: true, allowed: false, blocked_by: 'request_ai_off' })
    expect(req.resolution.gaps?.[0].title).toMatch(/^Mock/)
    expect(spy).not.toHaveBeenCalled()
  })
})
