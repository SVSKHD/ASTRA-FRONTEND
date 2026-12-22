import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

/** In-memory Aureon document store with a changes feed. */
function fakeDocs() {
  const docs = new Map<string, { data: Record<string, unknown>; updated_at: string }>()
  const changes: { kind: 'doc' | 'del'; ns: string; id: string; at: number }[] = []
  let clock = Date.now()
  const tick = () => new Date(++clock).toISOString()
  const json = (b: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...h } })
  const writes: string[] = []
  const lists: string[] = []
  let throttle = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const u = new URL(req.url)
    const m = u.pathname.match(/^\/api\/finance\/documents\/([^/]+)(?:\/(.+))?$/)
    if (u.pathname === '/api/finance/changes') {
      const since = Date.parse(u.searchParams.get('since')!)
      const fresh = changes.filter((c) => c.at > since)
      return json({
        cursor: new Date(clock).toISOString(), truncated: false, expenses: [], secured: [], trades: [],
        documents: fresh.filter((c) => c.kind === 'doc' && docs.has(c.ns + '/' + c.id)).map((c) => ({ namespace: c.ns, doc_id: c.id, ...docs.get(c.ns + '/' + c.id)! })),
        deleted: fresh.filter((c) => c.kind === 'del').map((c) => ({ kind: 'document', ref: c.ns + '/' + c.id, deleted_at: new Date(c.at).toISOString() })),
      })
    }
    if (!m) return json({ detail: 'Not Found' }, 404)
    const [, ns, id] = m
    if (req.method === 'GET' && !id) {
      lists.push(ns)
      const items = [...docs].filter(([k]) => k.startsWith(ns + '/')).map(([k, v]) => ({ namespace: ns, doc_id: decodeURIComponent(k.slice(ns.length + 1)), ...v }))
      return json({ items, total: items.length, limit: 500, offset: 0 })
    }
    const key = ns + '/' + decodeURIComponent(id)
    if (req.method === 'PUT' && throttle > 0) {
      throttle--
      return json({ detail: { code: 'rate_limited' } }, 429, { 'Retry-After': '12' })
    }
    if (req.method === 'PUT') {
      const body = await req.json()
      const at = tick()
      docs.set(key, { data: body.data, updated_at: at })
      changes.push({ kind: 'doc', ns, id: decodeURIComponent(id), at: Date.parse(at) })
      writes.push('PUT ' + key)
      return json({ namespace: ns, doc_id: id, data: body.data, updated_at: at })
    }
    if (req.method === 'DELETE') {
      docs.delete(key)
      changes.push({ kind: 'del', ns, id: decodeURIComponent(id), at: Date.parse(tick()) })
      writes.push('DELETE ' + key)
      return new Response(null, { status: 204 })
    }
    return json({ detail: 'nope' }, 405)
  })
  /** another device writes directly */
  const external = (ns: string, id: string, data: Record<string, unknown> | null) => {
    const at = tick()
    if (data) docs.set(ns + '/' + id, { data, updated_at: at })
    else docs.delete(ns + '/' + id)
    changes.push({ kind: data ? 'doc' : 'del', ns, id, at: Date.parse(at) })
  }
  return { docs, writes, lists, external, throttleNext: (n: number) => (throttle = n) }
}

async function boot() {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  vi.stubEnv('VITE_START_SIGNED_IN', '1')
  setActivePinia(createPinia())
  const { useWorkspaceSync, NS } = await import('./workspaceSync')
  const { useWorkspace } = await import('./workspace')
  const { useSettings } = await import('./settings')
  const { useAuth } = await import('./auth')
  return { sync: useWorkspaceSync(), ws: useWorkspace(), settings: useSettings(), auth: useAuth(), NS }
}
const settle = async (ms = 700) => {
  await nextTick()
  await vi.advanceTimersByTimeAsync(ms)
}

describe('workspace sync (Aureon documents)', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }))
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('loads what Aureon holds, then writes only what changed', async () => {
    const fake = fakeDocs()
    fake.docs.set('astra-ws4.tasks/t1', { data: { id: 't1', title: 'From server', tags: [], done: false }, updated_at: new Date().toISOString() })
    const { sync, ws } = await boot()
    await settle()
    expect(sync.state).toBe('ready')
    expect(ws.tasks.map((t) => t.title)).toEqual(['From server'])
    expect(ws.notes).toEqual([])
    // first use: only the default tag palette and default settings are saved
    expect(fake.writes.every((w) => w.startsWith('PUT astra-ws4.tags/') || w === 'PUT astra-ws4.prefs/settings' || w === 'PUT astra-ws4.prefs/theme')).toBe(true)
    expect(fake.writes).toContain('PUT astra-ws4.prefs/settings')
    fake.writes.length = 0

    ws.updTask('t1', { title: 'Edited' })
    ws.tasks = [...ws.tasks, { ...ws.tasks[0], id: 't2', title: 'New' }]
    await settle()
    expect(fake.writes.sort()).toEqual(['PUT astra-ws4.tasks/t1', 'PUT astra-ws4.tasks/t2'])
    fake.writes.length = 0

    ws.tasks = ws.tasks.filter((t) => t.id !== 't1')
    await settle()
    expect(fake.writes).toEqual(['DELETE astra-ws4.tasks/t1'])
  })

  it('syncs fitness records in their own namespace and clears them on sign-out', async () => {
    const fake = fakeDocs()
    const { sync, ws, auth, NS } = await boot()
    await settle()
    expect(sync.state).toBe('ready')
    expect(ws.fitness).toEqual([])
    expect(fake.lists).toContain(NS.fitness)
    ws.fitness = [{ id: 'routine1', kind: 'routine', name: 'My routine', exerciseIds: ['Air_Bike'], updated: '2020-01-01T00:00:00Z' }]
    await settle()
    expect(fake.writes).toContain('PUT astra-ws4.fitness/routine1')
    expect(fake.docs.get('astra-ws4.fitness/routine1')?.data.kind).toBe('routine')
    auth.set({ ph: 'out' })
    await nextTick()
    expect(ws.fitness).toEqual([])
  })

  it('applies another device’s changes and deletions, but never over unsaved local edits', async () => {
    const fake = fakeDocs()
    fake.docs.set('astra-ws4.notes/n1', { data: { id: 'n1', title: 'A' }, updated_at: new Date().toISOString() })
    fake.docs.set('astra-ws4.notes/n2', { data: { id: 'n2', title: 'B' }, updated_at: new Date().toISOString() })
    const { sync, ws } = await boot()
    await settle()
    fake.external('astra-ws4.notes', 'n1', { id: 'n1', title: 'A from phone' })
    fake.external('astra-ws4.notes', 'n3', { id: 'n3', title: 'New from phone' })
    fake.external('astra-ws4.notes', 'n2', null)
    await settle(5_100)
    expect(ws.notes.map((n) => n.title).sort()).toEqual(['A from phone', 'New from phone'])

    // a local edit not yet flushed wins over an incoming change
    ws.updNote('n1', { title: 'Mine' })
    fake.external('astra-ws4.notes', 'n1', { id: 'n1', title: 'Theirs' })
    sync.apply({ cursor: '', truncated: false, documents: [{ namespace: 'astra-ws4.notes', doc_id: 'n1', data: { id: 'n1', title: 'Theirs' }, updated_at: '' }], deleted: [], expenses: [], secured: [], trades: [] })
    expect(ws.note('n1')!.title).toBe('Mine')
  })

  it('a deleted task never comes back from a stale copy in the change feed', async () => {
    const fake = fakeDocs()
    const old = new Date().toISOString()
    fake.docs.set('astra-ws4.tasks/t1', { data: { id: 't1', title: 'Delete me', tags: [], done: false }, updated_at: old })
    fake.docs.set('astra-ws4.tasks/t2', { data: { id: 't2', title: 'Keep', tags: [], done: false }, updated_at: old })
    const { sync, ws } = await boot()
    await settle()
    const stale = { cursor: '', truncated: false, documents: [{ namespace: 'astra-ws4.tasks', doc_id: 't1', data: { id: 't1', title: 'Delete me', tags: [], done: false }, updated_at: old }], deleted: [], expenses: [], secured: [], trades: [] }

    // 1. deleted here, delete not sent yet: an incoming copy must not restore it
    ws.tasks = ws.tasks.filter((t) => t.id !== 't1')
    sync.apply(stale)
    expect(ws.tasks.map((t) => t.id)).toEqual(['t2'])

    // 2. delete reached Aureon; the same stale copy arrives again (e.g. the first poll's look-back)
    await settle()
    expect(fake.writes).toContain('DELETE astra-ws4.tasks/t1')
    sync.apply(stale)
    expect(ws.tasks.map((t) => t.id)).toEqual(['t2'])
    await settle(5_100)
    expect(ws.tasks.map((t) => t.id)).toEqual(['t2'])

    // 3. re-created on another device later: that newer version does come back
    fake.external('astra-ws4.tasks', 't1', { id: 't1', title: 'Made again on phone', tags: [], done: false })
    await settle(5_100)
    expect(ws.task('t1')?.title).toBe('Made again on phone')
  })

  it('a delete cut off by a reload is finished on the next load', async () => {
    localStorage.clear()
    const fake = fakeDocs()
    fake.docs.set('astra-ws4.tasks/t1', { data: { id: 't1', title: 'Gone', tags: [], done: false }, updated_at: new Date().toISOString() })
    fake.docs.set('astra-ws4.tasks/t2', { data: { id: 't2', title: 'Stay', tags: [], done: false }, updated_at: new Date().toISOString() })
    let { ws } = await boot()
    await settle()
    // the page closes while the DELETE is in flight: it never reaches Aureon
    const impl = vi.mocked(globalThis.fetch).getMockImplementation()!
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init)
      if (req.method === 'DELETE') return new Promise<Response>(() => {})
      return impl(input, init)
    })
    ws.tasks = ws.tasks.filter((t) => t.id !== 't1')
    await settle()
    expect(fake.docs.has('astra-ws4.tasks/t1')).toBe(true)
    // reload
    vi.mocked(globalThis.fetch).mockImplementation(impl)
    ;({ ws } = await boot())
    await settle()
    expect(ws.tasks.map((t) => t.id)).toEqual(['t2'])
    expect(fake.docs.has('astra-ws4.tasks/t1')).toBe(false)
    const { useSyncLog } = await import('./syncLog')
    expect(useSyncLog().entries.some((e) => e.kind === 'resume' && e.id === 't1')).toBe(true)
    expect(useSyncLog().entries.some((e) => e.kind === 'delete' && e.id === 't1' && e.status === 204)).toBe(true)
  })

  it('stamps writes with the device and build, without causing extra writes; a comeback is logged with its writer', async () => {
    localStorage.clear()
    const fake = fakeDocs()
    const { ws } = await boot()
    await settle()
    ws.tasks = [{ id: 'x', title: 'Stamped', desc: '', tags: [], scheduled: '2026-12-05', time: null, dur: 30, created: '', start: '', done: false, end: null, history: [], rollovers: [], noteIds: [], remId: null, keep: null }]
    await settle()
    expect((fake.docs.get('astra-ws4.tasks/x')!.data as { _w?: { d: string } })._w?.d).toMatch(/·/)
    fake.writes.length = 0
    await settle(5_100) // our own write comes back through the change feed
    expect(fake.writes).toEqual([])
    expect(ws.task('x')!).not.toHaveProperty('_w')

    // delete it, then something else writes it back: the next load says so
    ws.tasks = []
    await settle(1_000)
    fake.external('astra-ws4.tasks', 'x', { id: 'x', title: 'Stamped', _w: { d: 'iPhone · Safari · ab12', b: 'old-build', at: new Date(Date.now() + 1000).toISOString() } })
    const { ws: ws2 } = await boot()
    await settle()
    expect(ws2.task('x')).toBeTruthy()
    const { useSyncLog } = await import('./syncLog')
    const back = useSyncLog().entries.find((e) => e.kind === 'back' && e.id === 'x')
    expect(back?.note).toMatch(/iPhone · Safari · ab12 · build old-build/)
  })

  it('keeps failed writes pending and retries them', async () => {
    const fake = fakeDocs()
    const { sync, ws } = await boot()
    await settle()
    const real = globalThis.fetch as unknown as { getMockImplementation: () => typeof fetch }
    const impl = real.getMockImplementation()
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response('down', { status: 503 }))
    ws.events = [{ id: 'e1', title: 'Offsite', date: '2026-12-10', start: null, end: null, h: 200, allDay: true, src: 'local' }]
    await settle()
    expect(sync.pending).toBe(1)
    expect(sync.status.st).toBe('degraded')
    vi.mocked(globalThis.fetch).mockImplementation(impl)
    await settle(5_100)
    expect(sync.pending).toBe(0)
    expect(fake.docs.has('astra-ws4.events/e1')).toBe(true)
  })
  it('says so when this Aureon has no document store, and keeps working locally', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ detail: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/json' } }))
    const { sync, ws } = await boot()
    await settle()
    expect(sync.state).toBe('unsupported')
    expect(sync.status).toMatchObject({ st: 'disconnected' })
    expect(sync.status.sub).toMatch(/no workspace storage/)
    ws.tasks = [{ id: 'x', title: 'Local' } as never]
    expect(ws.tasks).toHaveLength(1)
  })

  it('resumes after session expiry without reloading, keeping edits made meanwhile', async () => {
    const fake = fakeDocs()
    fake.docs.set('astra-ws4.tasks/t1', { data: { id: 't1', title: 'Draft' }, updated_at: new Date().toISOString() })
    const { sync, ws, auth } = await boot()
    await settle()
    const listsBefore = fake.lists.length
    fake.writes.length = 0
    auth.expire()
    await settle()
    expect(sync.state).toBe('idle')
    ws.updTask('t1', { title: 'Edited while expired' })
    auth.set({ ph: null, from: null })
    await settle()
    expect(sync.state).toBe('ready')
    expect(fake.lists.length).toBe(listsBefore) // no full reload
    expect(fake.writes).toContain('PUT astra-ws4.tasks/t1')
    expect(ws.task('t1')!.title).toBe('Edited while expired')
  })

  it('signing out clears this device’s copy', async () => {
    const fake = fakeDocs()
    fake.docs.set('astra-ws4.tasks/t1', { data: { id: 't1', title: 'Private' }, updated_at: new Date().toISOString() })
    const { sync, ws, auth } = await boot()
    await settle()
    expect(ws.tasks).toHaveLength(1)
    auth.set({ ph: 'out' })
    await settle()
    expect(ws.tasks).toEqual([])
    expect(sync.state).toBe('idle')
  })

  it('waits out Retry-After when Aureon rate-limits a write', async () => {
    const fake = fakeDocs()
    const { ws } = await boot()
    await settle()
    fake.writes.length = 0
    fake.throttleNext(1)
    ws.events = [{ id: 'e1', title: 'Offsite', date: '2026-12-10', start: null, end: null, h: 200, allDay: true, src: 'local' }]
    await settle()
    expect(fake.writes).toEqual([])
    await settle(6_000) // a plain 5 s retry would have fired by now
    expect(fake.writes).toEqual([])
    await settle(6_500)
    expect(fake.writes).toEqual(['PUT astra-ws4.events/e1'])
  })
})
