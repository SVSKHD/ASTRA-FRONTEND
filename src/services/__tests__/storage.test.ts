/**
 * Storage service (/api/v1/storage) against a fake Aureon: paths, methods, query, bodies, CSRF,
 * error wording, and a missing route reading as "needs an update" (docs/storage-api.md).
 */
export {}
interface Call {
  method: string
  path: string
  query: Record<string, string>
  body: unknown
  csrf: string | null
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const err = (status: number, code: string) => json({ detail: { code, message: `server says ${code}` } }, status)

function fakeAureon(answer: (c: Call) => Response) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const text = req.method === 'GET' ? '' : await req.clone().text()
    const c = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: text ? JSON.parse(text) : undefined, csrf: req.headers.get('X-CSRF-Token') }
    calls.push(c)
    return answer(c)
  })
  return calls
}
async function load(adapter = 'aureon') {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', adapter)
  const client = await import('@/api/client')
  client.setCsrf('csrf-test')
  return { ...(await import('../storage')), client }
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('storage service: reads', () => {
  it('calls every read route of the contract', async () => {
    const { storageService: s } = await load()
    const op = { id: 'op 1' }
    const calls = fakeAureon((c) => json(c.path.endsWith('/operations') ? { items: [op] } : {}))
    await s.overview()
    await s.items()
    await s.duplicates()
    expect(await s.operations(20)).toEqual([op])
    await s.operation('op 1')
    await s.trash()
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/storage/overview',
      'GET /api/v1/storage/items',
      'GET /api/v1/storage/duplicates',
      'GET /api/v1/storage/operations',
      'GET /api/v1/storage/operations/op%201',
      'GET /api/v1/storage/trash',
    ])
    expect(calls[3].query).toEqual({ limit: '20' })
  })
  it('sends only the filters that are set, and never more than 200 rows', async () => {
    const { storageService: s } = await load()
    const calls = fakeAureon(() => json({}))
    await s.items({ q: 'a b', category: undefined, disk: 'ssd', service: '', state: 'eligible', unused_days: 90, min_bytes: 1024, sort: 'size', order: 'desc', limit: 999, offset: 0 })
    expect(calls[0].query).toEqual({ q: 'a b', disk: 'ssd', state: 'eligible', unused_days: '90', min_bytes: '1024', sort: 'size', order: 'desc', limit: '200', offset: '0' })
  })
  it('keeps null sizes null', async () => {
    const { storageService: s } = await load()
    fakeAureon(() => json({ items: [{ id: 'x', bytes: null }], total: 1, total_bytes: null }))
    const p = await s.items()
    expect(p.items[0].bytes).toBeNull()
    expect(p.total_bytes).toBeNull()
  })
  it('previews: an encoded same-origin address, and text returned as plain text', async () => {
    const { storageService: s } = await load()
    expect(s.previewUrl('a/b?c')).toBe('/api/v1/storage/items/a%2Fb%3Fc/preview')
    const calls = fakeAureon(() => new Response('<b>hi</b>', { headers: { 'Content-Type': 'text/plain' } }))
    expect(await s.previewText('a/b')).toBe('<b>hi</b>')
    expect(calls[0].path).toBe('/api/v1/storage/items/a%2Fb/preview')
    fakeAureon(() => err(409, 'preview_unavailable'))
    await expect(s.previewText('a')).rejects.toMatchObject({ status: 409, code: 'preview_unavailable', message: 'Aureon can’t read this file, so there is no preview.' })
  })
})

describe('storage service: writes', () => {
  it('plan, execute and config carry CSRF and exactly the contract’s bodies', async () => {
    const { storageService: s } = await load()
    const calls = fakeAureon((c) => json({}, c.path.endsWith('/execute') ? 202 : 200))
    await s.plan('trash', ['a', 'b'])
    await s.execute('p1', 'secret')
    await s.saveConfig({ warn_percent: 80, critical_percent: 90, retention_days: 30 })
    expect(calls.map((c) => [c.method, c.path, c.body, c.csrf])).toEqual([
      ['POST', '/api/v1/storage/plans', { action: 'trash', ids: ['a', 'b'] }, 'csrf-test'],
      ['POST', '/api/v1/storage/plans/p1/execute', { password: 'secret', confirm: true }, 'csrf-test'],
      ['PUT', '/api/v1/storage/config', { warn_percent: 80, critical_percent: 90, retention_days: 30 }, 'csrf-test'],
    ])
  })
  it('sends execute once, even when the agent is unavailable', async () => {
    const { storageService: s } = await load()
    const calls = fakeAureon(() => err(503, 'agent_unavailable'))
    await expect(s.execute('p', 'x')).rejects.toMatchObject({ code: 'agent_unavailable', status: 503 })
    expect(calls).toHaveLength(1)
  })
  it.each([
    [403, 'reauth_failed', 'That password was not accepted.'],
    [404, 'plan_not_found', 'This check expired or was already used. Check again.'],
    [409, 'nothing_to_do', 'Nothing in this selection can be changed.'],
  ])('%i %s reads as plain text', async (status, code, message) => {
    const { storageService: s } = await load()
    fakeAureon(() => err(status, code))
    await expect(s.execute('p', 'x')).rejects.toMatchObject({ status, code, message })
  })
})

describe('storage service: a server without the routes', () => {
  it('a bare 404 or a 405 means the server needs an update; a coded 404 does not', async () => {
    const { storageService: s, NEEDS_STORAGE } = await load()
    fakeAureon(() => json({ detail: 'Not Found' }, 404))
    await expect(s.overview()).rejects.toMatchObject({ code: 'needs_update', message: NEEDS_STORAGE })
    fakeAureon(() => new Response('<html>404</html>', { status: 404, headers: { 'Content-Type': 'text/html' } }))
    await expect(s.overview()).rejects.toMatchObject({ code: 'needs_update' })
    fakeAureon(() => json({ detail: 'Method Not Allowed' }, 405))
    await expect(s.plan('trash', ['a'])).rejects.toMatchObject({ code: 'needs_update' })
    fakeAureon(() => err(404, 'not_found'))
    await expect(s.operation('x')).rejects.toMatchObject({ code: 'not_found' })
  })
  it('mock mode has no sample data: every call says it is not connected', async () => {
    const { storageService: s } = await load('mock')
    const calls = fakeAureon(() => json({}))
    await expect(s.overview()).rejects.toMatchObject({ code: 'not_connected' })
    await expect(s.plan('purge', ['a'])).rejects.toMatchObject({ code: 'not_connected' })
    expect(calls).toHaveLength(0)
  })
})
