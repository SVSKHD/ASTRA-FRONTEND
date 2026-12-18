import { aureon, must, mockDelay, useMockAdapters, type Schemas } from '@/api/client'

/**
 * Aureon Music API clients and their keys (/api/v1/music/admin/*, admin session + CSRF).
 *
 * A key's plaintext comes back only from `issue` and `regenerate`; every list shows the public
 * prefix. Callers keep the plaintext in memory just long enough to copy it (never storage, logs
 * or the Timeline).
 */
export type MusicClient = Schemas['ClientOut']
export type MusicKey = Schemas['KeyOut']
export interface IssuedKey {
  key: MusicKey
  /** shown once */
  secret: string
}
export interface NewClient {
  slug: string
  name: string
  scopes: string[]
}
export interface NewKey {
  name: string
  scopes: string[]
  days: number
}

export interface MusicKeysService {
  /** null: this Aureon has no Music API (404) */
  clients(): Promise<MusicClient[] | null>
  addClient(c: NewClient): Promise<MusicClient>
  keys(clientId: string, activeOnly: boolean): Promise<MusicKey[]>
  issue(clientId: string, k: NewKey): Promise<IssuedKey>
  revoke(clientId: string, keyId: string): Promise<MusicKey>
  regenerate(clientId: string, keyId: string): Promise<IssuedKey>
}

const BASE = '/api/v1/music/admin'
const live: MusicKeysService = {
  async clients() {
    const r = await aureon.GET(`${BASE}/clients`)
    if (r.response.status === 404) return null
    return must(r).items
  },
  addClient: async (c) => must(await aureon.POST(`${BASE}/clients`, { body: { slug: c.slug, name: c.name, scopes: c.scopes } })),
  async keys(clientId, activeOnly) {
    const r = await aureon.GET(`${BASE}/clients/{client_id}/keys`, { params: { path: { client_id: clientId }, query: activeOnly ? { active: true } : {} } })
    return must(r).items
  },
  async issue(clientId, k) {
    const r = must(
      await aureon.POST(`${BASE}/clients/{client_id}/keys`, {
        params: { path: { client_id: clientId } },
        body: { name: k.name, scopes: k.scopes, expires_in_days: k.days },
      }),
    )
    return { key: r.key, secret: r.api_key }
  },
  revoke: async (clientId, keyId) => must(await aureon.DELETE(`${BASE}/clients/{client_id}/keys/{key_id}`, { params: { path: { client_id: clientId, key_id: keyId } } })),
  async regenerate(clientId, keyId) {
    const r = must(await aureon.POST(`${BASE}/clients/{client_id}/keys/{key_id}/regenerate`, { params: { path: { client_id: clientId, key_id: keyId } } }))
    return { key: r.key, secret: r.api_key }
  },
}

/** Mock adapter: an in-memory server with sample (not real) keys, labelled as such in the UI. */
function mockService(): MusicKeysService {
  const now = () => new Date().toISOString()
  const days = (n: number) => new Date(Date.now() + n * 864e5).toISOString()
  let n = 0
  const id = (p: string) => `${p}-${++n}`
  const clients: MusicClient[] = []
  const keys: MusicKey[] = []
  const make = (clientId: string, name: string, scopes: string[], d: number): IssuedKey => {
    const prefix = 'amk_sample' + String(n).padStart(2, '0')
    const key: MusicKey = { id: id('k'), client_id: clientId, name, prefix, scopes: [...scopes].sort(), expires_at: days(d), revoked_at: null, last_used_at: null, created_at: now(), active: true }
    keys.unshift(key)
    return { key, secret: `${prefix}_sample-not-a-real-key` }
  }
  const find = (keyId: string) => {
    const k = keys.find((x) => x.id === keyId)
    if (!k) throw new Error('no such key')
    return k
  }
  return {
    clients: async () => (await mockDelay(250), clients.map((c) => ({ ...c }))),
    async addClient(c) {
      await mockDelay(300)
      const out: MusicClient = { id: id('c'), slug: c.slug, name: c.name, scopes: [...c.scopes].sort(), rate_limit_per_minute: 120, max_active_renders: 3, active: true, created_at: now(), updated_at: now() }
      clients.push(out)
      return out
    },
    keys: async (clientId, activeOnly) => (await mockDelay(200), keys.filter((k) => k.client_id === clientId && (!activeOnly || k.active)).map((k) => ({ ...k }))),
    issue: async (clientId, k) => (await mockDelay(300), make(clientId, k.name, k.scopes, k.days)),
    async revoke(_c, keyId) {
      await mockDelay(250)
      const k = find(keyId)
      Object.assign(k, { revoked_at: now(), active: false })
      return { ...k }
    },
    async regenerate(clientId, keyId) {
      await mockDelay(300)
      const old = find(keyId)
      Object.assign(old, { revoked_at: now(), active: false })
      return make(clientId, old.name, old.scopes, 365)
    },
  }
}

export const musicKeysService: MusicKeysService = useMockAdapters() ? mockService() : live
