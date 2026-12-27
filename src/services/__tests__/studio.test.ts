/** Studio service against a fake Aureon: CSRF, raw pieces, the three error shapes, a missing Studio. */
export {}
interface Call { method: string; path: string; query: Record<string, string>; bytes: Uint8Array; csrf: string | null; type: string | null }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

function fakeAureon(answer: (c: Call) => Response) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const c = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), bytes: new Uint8Array(await req.clone().arrayBuffer()), csrf: req.headers.get('X-CSRF-Token'), type: req.headers.get('Content-Type') }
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
  return (await import('../studio')).studioService
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
const BASE = '/api/v1/studio'
const text = (c: Call) => JSON.parse(new TextDecoder().decode(c.bytes))

describe('studio service', () => {
  it('reads without a CSRF value and writes with it, once', async () => {
    const s = await load()
    const calls = fakeAureon(() => json({}))
    await s.projects('motiondozze', { state: 'archived', cursor: 'n 1' })
    await s.revise('motiondozze', 'p1', { base_revision: 3, title: 'New', note: '' })
    await s.withdraw('motiondozze', 'p1', 'a1')
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `GET ${BASE}/brands/motiondozze/projects`,
      `POST ${BASE}/brands/motiondozze/projects/p1/revisions`,
      `DELETE ${BASE}/brands/motiondozze/projects/p1/approvals/a1`,
    ])
    expect(calls[0].query).toEqual({ state: 'archived', cursor: 'n 1' })
    expect(calls.map((c) => c.csrf)).toEqual([null, 'csrf-test', 'csrf-test'])
    expect(text(calls[1])).toEqual({ base_revision: 3, title: 'New', note: '' })
  })
  it('sends a piece as raw bytes at its offset', async () => {
    const s = await load()
    const calls = fakeAureon(() => json({ id: 'u1', bytes: 10, offset: 7, max_piece_bytes: 4 }))
    const r = await s.sendPiece('motiondozze', 'p1', 'u1', 4, new Uint8Array([0, 255, 7]).buffer)
    expect(r.offset).toBe(7)
    expect([calls[0].method, calls[0].query.offset, calls[0].type, calls[0].csrf]).toEqual(['PUT', '4', 'application/octet-stream', 'csrf-test'])
    expect([...calls[0].bytes]).toEqual([0, 255, 7])
  })
  it('answers 204 without a body', async () => {
    const s = await load()
    fakeAureon(() => new Response(null, { status: 204 }))
    await expect(s.removeGrant('motiondozze', 'u')).resolves.toBeUndefined()
  })
  it.each([
    ['a string', 403, 'Admin role required', { message: 'Admin role required', code: undefined }],
    ['an object', 409, { code: 'revision_conflict', message: 'The project is at revision 4; reload it.' }, { message: 'The project is at revision 4; reload it.', code: 'revision_conflict' }],
    ['a list', 422, [{ msg: 'Field required' }, { msg: 'Too long' }], { message: 'Field required; Too long', code: undefined }],
    ['an administrator’s case', 500, { code: 'storage_unavailable', message: 'The media disk is not mounted.' }, { message: 'The media disk is not mounted. An administrator has to look at this.', code: 'storage_unavailable' }],
  ])('reads an error whose detail is %s', async (_n, status, detail, want) => {
    const s = await load()
    fakeAureon(() => json({ detail }, status))
    await expect(s.project('motiondozze', 'p1')).rejects.toMatchObject({ status, ...want })
  })
  it('tells a missing Studio from a missing project', async () => {
    const s = await load()
    fakeAureon((c) => (c.path.endsWith('/brands') ? json({ detail: 'Not Found' }, 404) : json({ detail: { code: 'project_not_found', message: 'Project not found.' } }, 404)))
    await expect(s.brands()).rejects.toMatchObject({ code: 'needs_update' })
    await expect(s.project('motiondozze', 'nope')).rejects.toMatchObject({ code: 'project_not_found' })
  })
  it('asks nothing in mock mode', async () => {
    const s = await load('mock')
    const calls = fakeAureon(() => json([]))
    await expect(s.brands()).rejects.toMatchObject({ code: 'not_connected' })
    expect(calls).toEqual([])
  })
})
