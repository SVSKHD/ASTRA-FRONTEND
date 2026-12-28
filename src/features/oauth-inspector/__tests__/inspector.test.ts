import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { authorizationUrl, acceptResponse, beginRequest, fingerprint, StaleState, START_TTL_MS, stateFor } from '../binding'
import { oauthError, parseCallback, stateOf, toJson } from '../params'

const BASE = 'https://spasta.online/oauth/callback'
let session = 's1'
vi.mock('@/services/auth', () => ({ authService: { sessions: async () => (session ? [{ id: 'other', cur: false }, { id: session, cur: true }] : Promise.reject(new Error('down'))) } }))

beforeEach(() => {
  session = 's1'
  localStorage.clear()
  setActivePinia(createPinia())
})
afterEach(() => {
  vi.useRealTimers()
  history.replaceState(null, '', '/')
})

describe('parameters', () => {
  it('keeps every query and fragment parameter, decoded, repeats and unknown names included', () => {
    const p = parseCallback(BASE + '?code=a%2Fb&x=1&x=2&__proto__=p&empty=#access_token=t+1&anything_new=z')
    expect(p.map((q) => [q.source, q.name, q.value])).toEqual([
      ['query', 'code', 'a/b'], ['query', 'x', '1'], ['query', 'x', '2'], ['query', '__proto__', 'p'], ['query', 'empty', ''],
      ['fragment', 'access_token', 't 1'], ['fragment', 'anything_new', 'z'],
    ])
    const j = toJson(p)
    expect(j).toContain('"__proto__": "p"')
    expect(JSON.parse(j)).toMatchObject({ query: { code: 'a/b', x: ['1', '2'], empty: '' }, fragment: { access_token: 't 1' } })
  })
  it('masks anything it does not know to be public', () => {
    const p = parseCallback(BASE + '?code=1&state=1&brand_new=1&scope=1&error_reason=1&errand=1')
    expect(p.filter((q) => q.sensitive).map((q) => q.name)).toEqual(['code', 'state', 'brand_new', 'errand'])
  })
  it('reads errors from the query or the fragment', () => {
    expect(oauthError(parseCallback(BASE + '?error=access_denied&error_description=User+said+no'))).toEqual({ code: 'access_denied', description: 'User said no' })
    expect(oauthError(parseCallback(BASE + '#error_code=200&error_message=Nope'))).toEqual({ code: '200', description: 'Nope' })
    expect(oauthError(parseCallback(BASE + '?code=1'))).toBeNull()
  })
  it('does not pick between several states', () => {
    expect(stateOf(parseCallback(BASE + '?state=a#state=b'))).toBeNull()
  })
})

describe('session binding', () => {
  it('accepts a response once, for the session that started it', async () => {
    const state = await beginRequest('s1')
    expect(localStorage.getItem('spasta-oauth-inspector')).not.toContain(state)
    expect(await acceptResponse('s2', state)).toBe(false)
    expect(await acceptResponse('s1', 'guess')).toBe(false)
    expect(await acceptResponse('s1', null)).toBe(false)
    expect(await acceptResponse('s1', state)).toBe(true)
    expect(await acceptResponse('s1', state)).toBe(false)
  })
  it('expires', async () => {
    const state = await beginRequest('s1', 1000)
    expect(await acceptResponse('s1', state, 1000 + START_TTL_MS)).toBe(false)
  })
  it('keeps the open state a pasted link already carries, and refuses an older one of ours', async () => {
    const link = (s: string) => ` https://p.example/auth?client_id=1&state=${s} `
    const first = await beginRequest('s1')
    expect(await stateFor(link(first), 's1')).toBe(first)
    expect(await acceptResponse('s1', first)).toBe(true)
    await expect(stateFor(link(first), 's1')).rejects.toThrow(StaleState) // used up
    const old = await beginRequest('s1')
    const open = await beginRequest('s1')
    await expect(stateFor(link(old), 's1')).rejects.toThrow(StaleState)
    await expect(stateFor(link(open), 's2')).rejects.toThrow(StaleState)
    await expect(stateFor(link(open), 's1', Date.now() + START_TTL_MS + 1)).rejects.toThrow(StaleState)
    expect(await acceptResponse('s1', open)).toBe(true) // the refusals left it open
  })
  it('gives links without a value of ours a new state', async () => {
    for (const q of ['', '&state=example']) {
      const s = await stateFor('https://p.example/auth?client_id=1' + q, 's1')
      expect(s).toMatch(/^[0-9a-f]{64}$/)
      expect(await acceptResponse('s1', s)).toBe(true)
    }
  })
  it('describes a state without giving it away', async () => {
    expect(await fingerprint('abc')).toBe('ba7816bf')
  })
  it('sets state and redirect_uri, leaves the rest, and refuses what it cannot serve', () => {
    const u = new URL(authorizationUrl(' https://p.example/auth?client_id=1&state=old&redirect_uri=x ', 'new', BASE))
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: '1', state: 'new', redirect_uri: BASE })
    for (const bad of ['nope', 'javascript:alert(1)', 'http://p.example/', 'https://p.example/?response_mode=form_post']) expect(() => authorizationUrl(bad, 's', BASE)).toThrow()
  })
})

// the first page import compiles the component, which can take seconds on a busy build machine
describe('page', { timeout: 30_000 }, () => {
  async function open(url: string) {
    vi.resetModules()
    history.replaceState(null, '', url)
    const { default: Page } = await import('../OAuthCallbackPage.vue')
    expect(location.pathname + location.search + location.hash).toBe('/oauth/callback')
    const w = mount(Page, { global: { plugins: [createPinia()] } })
    await w.vm.$nextTick()
    // digests settle outside the microtask queue
    await vi.waitFor(() => expect(w.text()).not.toContain('Checking this response'), 10_000)
    await flushPromises()
    return w
  }
  it('shows a matching response masked, reveals on request and clears it', async () => {
    const state = await beginRequest('s1')
    const w = await open(`/oauth/callback?code=SECRET&state=${state}&scope=email#extra=HIDDEN`)
    expect(w.findAll('[data-test=param]')).toHaveLength(4)
    await vi.waitFor(() => expect(w.find('[data-test=received]').exists()).toBe(true), 10_000)
    expect(w.get('[data-test=received]').text()).toContain(`64 characters, fingerprint ${await fingerprint(state)}`)
    expect(w.html()).not.toContain(state)
    expect(w.html()).not.toMatch(/SECRET|HIDDEN/)
    expect(w.text()).toContain('email')
    await w.get('[aria-label="Show code"]').trigger('click')
    expect(w.text()).toContain('SECRET')
    await w.get('[data-test=clear]').trigger('click')
    expect(w.html()).not.toContain('SECRET')
    expect(w.text()).toContain('Cleared')
    w.unmount()
  })
  it('discards a response this session did not start', async () => {
    const w = await open('/oauth/callback?code=SECRET&state=forged&error=access_denied')
    expect(w.get('[data-test=refused]').text()).toContain('access_denied')
    expect(w.html()).not.toMatch(/SECRET|forged/)
    expect(w.find('[data-test=copy-json]').exists()).toBe(false)
    w.unmount()
  })
  it('keeps the response, unseen, while the session cannot be checked', async () => {
    const state = await beginRequest('s1')
    session = ''
    const w = await open(`/oauth/callback?error=server_error&error_description=Later&state=${state}`)
    expect(w.text()).not.toContain('Later')
    session = 's1'
    await w.findAll('button').find((b) => b.text() === 'Try again')!.trigger('click')
    await vi.waitFor(() => expect(w.find('[data-test=oauth-error]').exists()).toBe(true))
    expect(w.get('[data-test=oauth-error]').text()).toContain('Later')
    w.unmount()
  })
  it('leaves other addresses alone', async () => {
    vi.resetModules()
    history.replaceState(null, '', '/profile?view=timeline')
    const { takeCallback } = await import('../capture')
    expect(location.search).toBe('?view=timeline')
    expect(takeCallback()).toBeNull()
  })
})
