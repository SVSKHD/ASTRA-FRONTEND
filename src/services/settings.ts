import { aureon, must, mockDelay, useMockAdapters, type Schemas } from '@/api/client'
import type { EnvKey } from '@/types'

/**
 * Aureon runtime settings + secrets (/api/v1/settings). Values come back masked;
 * reveal and writes to re-auth-gated keys need the password or this session's
 * re-auth stamp (see approvals.reauth).
 */
export interface SettingsService {
  /** null in mock mode: the UI keeps its fixture keys */
  list(): Promise<EnvKey[] | null>
  put(key: string, value: string, password?: string): Promise<void>
  remove(key: string, password?: string): Promise<void>
  reveal(key: string, password?: string): Promise<string>
  test(key: string): Promise<{ ok: boolean; detail?: string }>
  reload(): Promise<void>
}

type SettingOut = Schemas['SettingOut']
const ago = (iso: string | null | undefined) => {
  if (!iso) return ''
  const m = Math.round((Date.now() - Date.parse(iso)) / 6e4)
  return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)} days ago`
}

export function toUiKey(s: SettingOut, tests: Record<string, unknown> = {}): EnvKey {
  const t = tests[s.key] ?? tests[s.category]
  const tok = t && typeof t === 'object' && 'ok' in t ? ((t as { ok: boolean }).ok ? 'ok' : 'failed') : null
  return {
    id: s.key,
    key: s.key,
    cat: s.category,
    env: 'production',
    proj: 'aureon-server',
    kind: s.is_secret ? 'secret' : s.kind,
    mask: s.is_secret ? s.masked || '' : (s.value ?? s.masked ?? ''),
    src: s.source,
    upd: ago(s.updated_at),
    test: tok,
    rot: false,
    exp: s.expires_at ? (s.expires_soon ? 'Expires soon' : 'Expires ' + new Date(s.expires_at).toLocaleDateString()) : '',
    desc: s.description,
    reauth: s.requires_reauth,
    managed: s.managed,
  }
}

const P = (key: string) => ({ params: { path: { key } } })
const live: SettingsService = {
  async list() {
    const r = must(await aureon.GET('/api/v1/settings'))
    return r.settings.map((s) => toUiKey(s, r.tests as Record<string, unknown>))
  },
  put: async (key, value, password) => void must(await aureon.PUT('/api/v1/settings/{key}', { ...P(key), body: { value, password: password ?? null } })),
  remove: async (key, password) => void must(await aureon.DELETE('/api/v1/settings/{key}', { ...P(key), body: { password: password ?? null } })),
  async reveal(key, password) {
    const r = must(await aureon.POST('/api/v1/settings/{key}/reveal', { ...P(key), body: { password: password ?? null } }))
    return r.live ?? r.db ?? r.env ?? ''
  },
  async test(key) {
    const r = must(await aureon.POST('/api/v1/settings/{key}/test', P(key)))
    return { ok: r.ok, detail: r.detail }
  },
  reload: async () => void must(await aureon.POST('/api/v1/settings/reload')),
}
const mock: SettingsService = {
  list: async () => null,
  put: async () => void (await mockDelay(500)),
  remove: async () => void (await mockDelay(300)),
  reveal: async () => {
    await mockDelay(500)
    return 'sk-sample-••••-not-a-real-key'
  },
  test: async () => {
    await mockDelay(900)
    return { ok: true }
  },
  reload: async () => void (await mockDelay(400)),
}
export const settingsService: SettingsService = useMockAdapters() ? mock : live
