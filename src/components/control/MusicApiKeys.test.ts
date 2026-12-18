// Settings → Music API: add a client, issue a key shown once (copy, then dropped), list active
// keys, revoke and regenerate, each through the admin routes with the session client.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), DELETE: vi.fn() }))
vi.mock('@/api/client', () => ({ aureon: api }))

import MusicApiKeys from './MusicApiKeys.vue'

const res = (data: unknown, status = 200) => ({
  data: status < 400 ? data : undefined,
  error: status >= 400 ? data : undefined,
  response: { ok: status < 400, status },
})

const BASE = '/api/v1/music/admin'
const SECRET = 'amk_abcd1234_' + 'S'.repeat(43)
const SECRET2 = 'amk_efgh5678_' + 'T'.repeat(43)
const CLIENT = {
  id: 'c-1',
  slug: 'aquakart',
  name: 'Aquakart CRM',
  scopes: ['music:preview', 'music:read', 'music:recommend', 'music:render'],
  rate_limit_per_minute: 120,
  max_active_renders: 3,
  active: true,
  created_at: '2026-12-18T10:00:00Z',
  updated_at: '2026-12-18T10:00:00Z',
}
const KEY = {
  id: 'k-1',
  client_id: 'c-1',
  name: 'aquakart-music',
  prefix: 'amk_abcd1234',
  scopes: CLIENT.scopes,
  expires_at: new Date(Date.now() + 365 * 86_400_000).toISOString(),
  revoked_at: null,
  last_used_at: null,
  created_at: '2026-12-18T10:00:00Z',
  active: true,
}
const KEY2 = { ...KEY, id: 'k-2', prefix: 'amk_efgh5678' }

let clients: unknown[] = []
let keys: unknown[] = []
const writeText = vi.fn()

function serve() {
  api.GET.mockImplementation(async (path: string) => {
    if (path === `${BASE}/clients`) return res({ items: clients })
    if (path === `${BASE}/clients/{client_id}/keys`) return res({ items: keys })
    return res({ detail: 'Not Found' }, 404)
  })
}

let w: VueWrapper | null = null
async function open() {
  w = mount(MusicApiKeys, { attachTo: document.body })
  await flushPromises()
  return w
}
const body = () => document.body
const byTest = (id: string) => body().querySelector<HTMLElement>(`[data-testid="${id}"]`)
async function click(id: string) {
  byTest(id)!.click()
  await flushPromises()
}

beforeEach(() => {
  api.GET.mockReset()
  api.POST.mockReset()
  api.DELETE.mockReset()
  clients = [CLIENT]
  keys = [KEY]
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  serve()
})
afterEach(() => {
  w?.unmount()
  w = null
  document.body.innerHTML = ''
})

describe('MusicApiKeys', () => {
  it('says so when the server has no Music API', async () => {
    api.GET.mockResolvedValue(res({ detail: 'Not Found' }, 404))
    await open()
    expect(body().textContent).toContain('Music is not on this server')
  })

  it('lists only active keys by default, by prefix, never a secret', async () => {
    await open()
    const call = api.GET.mock.calls.find(([p]) => p === `${BASE}/clients/{client_id}/keys`)!
    expect(call[1]).toEqual({ params: { path: { client_id: 'c-1' }, query: { active: true } } })
    const list = byTest('music-keys')!
    expect(list.textContent).toContain('aquakart-music')
    expect(list.textContent).toContain('amk_abcd1234')
    expect(list.textContent).toContain('Active')
    expect(list.textContent).toContain('Never used')
  })

  it('adds the Aquakart client with the four scopes', async () => {
    clients = []
    keys = []
    await open()
    await click('music-add-client')
    const form = byTest('music-client-form')!
    const set = (id: string, v: string) => {
      const el = form.querySelector<HTMLInputElement>(
        `[data-testid="${id}"] input, input[data-testid="${id}"]`,
      )!
      el.value = v
      el.dispatchEvent(new Event('input'))
    }
    set('music-client-slug', 'aquakart')
    set('music-client-name', 'Aquakart CRM')
    api.POST.mockImplementation(async () => {
      clients = [CLIENT]
      return res(CLIENT, 201)
    })
    form.dispatchEvent(new Event('submit'))
    await flushPromises()
    expect(api.POST).toHaveBeenCalledWith(`${BASE}/clients`, {
      body: {
        slug: 'aquakart',
        name: 'Aquakart CRM',
        scopes: ['music:read', 'music:preview', 'music:recommend', 'music:render'],
      },
    })
    expect(byTest('music-notice')!.textContent).toContain('Added Aquakart CRM')
  })

  it('issues a 365-day key, shows it once, copies it, then drops it', async () => {
    await open()
    await click('music-issue-key')
    const form = byTest('music-key-form')!
    api.POST.mockResolvedValue(res({ key: KEY, api_key: SECRET }, 201))
    form.dispatchEvent(new Event('submit'))
    await flushPromises()
    expect(api.POST).toHaveBeenCalledWith(`${BASE}/clients/{client_id}/keys`, {
      params: { path: { client_id: 'c-1' } },
      body: { name: 'aquakart-music', scopes: CLIENT.scopes, expires_in_days: 365 },
    })
    expect(byTest('music-secret')!.textContent).toBe(SECRET)
    await click('music-copy')
    expect(writeText).toHaveBeenCalledWith(SECRET)
    expect(byTest('music-reveal')!.textContent).toContain('Copied')
    await click('music-reveal-done')
    expect(byTest('music-secret')).toBeNull()
    expect(body().innerHTML).not.toContain(SECRET)
    expect(byTest('music-notice')!.textContent).toContain('amk_abcd1234')
    expect(byTest('music-notice')!.textContent).not.toContain(SECRET)
  })

  it('revokes a key only after confirming', async () => {
    await open()
    await click('music-revoke')
    expect(api.DELETE).not.toHaveBeenCalled()
    api.DELETE.mockResolvedValue(res({ ...KEY, revoked_at: '2026-12-18T12:00:00Z' }))
    keys = []
    await click('music-confirm-yes')
    expect(api.DELETE).toHaveBeenCalledWith(`${BASE}/clients/{client_id}/keys/{key_id}`, {
      params: { path: { client_id: 'c-1', key_id: 'k-1' } },
    })
    expect(byTest('music-notice')!.textContent).toContain('Revoked aquakart-music')
    expect(byTest('music-no-keys')).not.toBeNull()
  })

  it('regenerates a key and shows the replacement once', async () => {
    await open()
    await click('music-regenerate')
    api.POST.mockResolvedValue(res({ key: KEY2, api_key: SECRET2 }, 201))
    keys = [KEY2]
    await click('music-confirm-yes')
    expect(api.POST).toHaveBeenCalledWith(`${BASE}/clients/{client_id}/keys/{key_id}/regenerate`, {
      params: { path: { client_id: 'c-1', key_id: 'k-1' } },
    })
    expect(byTest('music-secret')!.textContent).toBe(SECRET2)
    await click('music-reveal-done')
    expect(body().innerHTML).not.toContain(SECRET2)
    expect(byTest('music-notice')!.textContent).toContain('the old one no longer works')
  })

  it('explains a refusal from the server', async () => {
    await open()
    await click('music-regenerate')
    api.POST.mockResolvedValue(res({ detail: { code: 'key_revoked', message: 'x' } }, 409))
    await click('music-confirm-yes')
    expect(byTest('music-notice')!.textContent).toContain('already revoked')
    expect(byTest('music-secret')).toBeNull()
  })
})
