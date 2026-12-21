import { createPinia, setActivePinia } from 'pinia'
import { checkClient, checkKey, errorText, keyState, scopeLabel } from './musicKeys'
import type { MusicKey } from '@/services/musicKeys'

const DAY = 864e5
const NOW = Date.now()
const at = (days: number) => new Date(NOW + days * DAY).toISOString()
const key = (over: Partial<MusicKey> = {}): MusicKey => ({
  id: 'k1', client_id: 'c1', name: 'aquakart-music', prefix: 'amk_abcd1234', scopes: ['music:read'],
  expires_at: at(365), revoked_at: null, last_used_at: null, created_at: at(0), active: true, ...over,
}) // prettier-ignore

describe('music key helpers', () => {
  it('states: active, near expiry, expired, revoked', () => {
    expect(keyState(key(), NOW)).toMatchObject({ label: 'Active', usable: true })
    expect(keyState(key({ expires_at: at(14.5) }), NOW)).toMatchObject({ label: 'Expires in 15 days', usable: true })
    expect(keyState(key({ expires_at: at(0.5) }), NOW).label).toBe('Expires tomorrow')
    expect(keyState(key({ expires_at: at(-0.01) }), NOW)).toMatchObject({ label: 'Expired', usable: false })
    expect(keyState(key({ revoked_at: at(-1) }), NOW)).toMatchObject({ label: 'Revoked', usable: false })
    expect(keyState(key({ expires_at: null }), NOW).label).toBe('Active')
  })

  it('form checks accept the Aquakart client and a 365-day key', () => {
    const c = { slug: 'aquakart', name: 'Aquakart CRM', scopes: ['music:read', 'music:preview', 'music:recommend', 'music:render'] }
    expect(checkClient(c)).toEqual({})
    expect(checkClient({ ...c, slug: 'Aqua Kart' }).slug).toBeTruthy()
    expect(checkClient(c, ['aquakart']).slug).toMatch(/already exists/)
    expect(checkClient({ ...c, scopes: [] }).scopes).toBeTruthy()
    expect(checkKey({ name: 'aquakart-music', days: 365, scopes: ['music:read'] })).toEqual({})
    expect(checkKey({ name: 'k', days: 0, scopes: ['music:read'] }).days).toBeTruthy()
    expect(checkKey({ name: 'k', days: null, scopes: ['music:read'] }).days).toBeTruthy()
    expect(checkKey({ name: ' ', days: 30, scopes: ['music:read'] }).name).toBeTruthy()
  })

  it('labels scopes and explains refusals', () => {
    expect(scopeLabel('music:recommend')).toBe('Recommend')
    expect(errorText({ status: 409, code: 'client_exists' }, 'x')).toMatch(/already exists/)
    expect(errorText({ status: 403 }, 'x')).toMatch(/admin/)
    expect(errorText({}, 'fallback')).toBe('fallback')
  })
})

/** A fake Aureon for the admin routes; records method, path, body and the CSRF header. */
function fakeAureon() {
  const calls: { method: string; path: string; body: unknown; csrf: string | null }[] = []
  const CLIENT = { id: 'c-1', slug: 'aquakart', name: 'Aquakart CRM', scopes: ['music:preview', 'music:read', 'music:recommend', 'music:render'], rate_limit_per_minute: 120, max_active_renders: 3, active: true, created_at: at(0), updated_at: at(0) }
  const K1 = key({ id: 'k-1', prefix: 'amk_abcd1234', scopes: CLIENT.scopes })
  const K2 = key({ id: 'k-2', prefix: 'amk_efgh5678', scopes: CLIENT.scopes })
  const SECRET1 = 'amk_abcd1234_' + 'S'.repeat(43)
  const SECRET2 = 'amk_efgh5678_' + 'T'.repeat(43)
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const text = req.method === 'GET' ? '' : await req.clone().text()
    calls.push({ method: req.method, path: url.pathname + url.search, body: text ? JSON.parse(text) : undefined, csrf: req.headers.get('X-CSRF-Token') })
    const p = url.pathname
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } })
    if (req.method === 'GET' && p === '/api/v1/music/admin/clients') return json({ items: [CLIENT] })
    if (req.method === 'POST' && p === '/api/v1/music/admin/clients') return json(CLIENT, 201)
    if (req.method === 'GET' && p.endsWith('/keys')) return json({ items: [K1] })
    if (req.method === 'POST' && p.endsWith('/keys')) return json({ key: K1, api_key: SECRET1 }, 201)
    if (req.method === 'POST' && p.endsWith('/regenerate')) return json({ key: K2, api_key: SECRET2 }, 201)
    if (req.method === 'DELETE') return json({ ...K1, revoked_at: at(0), active: false })
    return json({ detail: 'Not Found' }, 404)
  })
  return { calls, SECRET1, SECRET2 }
}

describe('Music API keys against Aureon', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })
  async function setup() {
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    document.cookie = 'aureon_csrf=csrf-test'
    setActivePinia(createPinia())
    const f = fakeAureon()
    const { useMusicKeys } = await import('./musicStore')
    const { useUi } = await import('@/stores/ui')
    const { useWorkspace } = await import('@/stores/workspace')
    return { ...f, st: useMusicKeys(), ui: useUi(), ws: useWorkspace() }
  }

  it('lists clients and only active keys, then adds the Aquakart client with CSRF', async () => {
    const { calls, st } = await setup()
    await st.load()
    expect(st.client?.slug).toBe('aquakart')
    expect(calls.find((c) => c.path.includes('/keys'))!.path).toBe('/api/v1/music/admin/clients/c-1/keys?active=true')
    expect(await st.addClient({ slug: 'aquakart', name: 'Aquakart CRM', scopes: ['music:read', 'music:preview', 'music:recommend', 'music:render'] })).toBeNull()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post).toMatchObject({ path: '/api/v1/music/admin/clients', csrf: 'csrf-test' })
    expect(post.body).toEqual({ slug: 'aquakart', name: 'Aquakart CRM', scopes: ['music:read', 'music:preview', 'music:recommend', 'music:render'] })
  })

  it('issues a 365-day key, shows it once and drops it on close; Timeline names the prefix only', async () => {
    const { calls, st, ui, ws, SECRET1 } = await setup()
    await st.load()
    expect(await st.issue({ name: 'aquakart-music', scopes: st.client!.scopes, days: 365 })).toBeNull()
    expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/keys'))!.body).toEqual({ name: 'aquakart-music', scopes: st.client!.scopes, expires_in_days: 365 })
    expect(ui.isOpen('mReveal')).toBe(true)
    expect(st.reveal?.secret).toBe(SECRET1)
    ui.closeTop() // backdrop, Esc or back swipe
    expect(st.reveal).toBeNull()
    expect(JSON.stringify(ws.log)).not.toContain(SECRET1)
    expect(JSON.stringify(ws.log)).toContain('amk_abcd1234')
  })

  it('regenerates and revokes through the admin routes; the new key is shown once', async () => {
    const { calls, st, ui, SECRET2 } = await setup()
    await st.load()
    expect(await st.act('k-1', 'regenerate')).toBeNull()
    expect(calls.at(-2)).toMatchObject({ method: 'POST', path: '/api/v1/music/admin/clients/c-1/keys/k-1/regenerate', csrf: 'csrf-test' })
    expect(st.reveal?.secret).toBe(SECRET2)
    ui.close('mReveal')
    expect(st.reveal).toBeNull()
    await st.loadKeys()
    expect(await st.act('k-1', 'revoke')).toBeNull()
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/v1/music/admin/clients/c-1/keys/k-1')).toBe(true)
  })

  it('says so when the server has no Music API', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    setActivePinia(createPinia())
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/json' } }))
    const { useMusicKeys } = await import('./musicStore')
    const st = useMusicKeys()
    await st.load()
    expect(st.missing).toBe(true)
  })
})
