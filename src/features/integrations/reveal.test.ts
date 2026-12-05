import { createPinia, setActivePinia } from 'pinia'

describe('revealing a secret after the password check', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })
  it('sends the password with the reveal request (Aureon needs it there), then forgets it', async () => {
    const bodies: { path: string; body: unknown }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init)
      const path = new URL(req.url).pathname
      const body = req.method === 'GET' ? null : await req.clone().json().catch(() => null)
      bodies.push({ path, body })
      const out = path.endsWith('/reveal') ? { key: 'ANTHROPIC_API_KEY', live: 'sk-live', db: null, env: null, db_present: true, expected: null } : {}
      return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    setActivePinia(createPinia())
    const { useIntegrations } = await import('./store')
    const { useWorkspace } = await import('@/stores/workspace')
    const ws = useWorkspace()
    ws.keys = [{ id: 'ANTHROPIC_API_KEY', key: 'ANTHROPIC_API_KEY', cat: 'ai', env: 'production', proj: 'aureon-server', mask: '••••', upd: '', src: 'db', exp: '', test: null } as never]
    const st = useIntegrations()
    st.pending = { id: 'ANTHROPIC_API_KEY', action: 'reveal' }
    await st.completeReauth('correct horse')
    const reveal = bodies.find((b) => b.path === '/api/v1/settings/ANTHROPIC_API_KEY/reveal')
    expect(reveal?.body).toEqual({ password: 'correct horse' })
    expect(st.ks.reveal.ANTHROPIC_API_KEY.value).toBe('sk-live')

    // a later change without a new password check does not reuse it
    await st.saveSettingLive('ANTHROPIC_API_KEY', 'x')
    const put = bodies.find((b) => b.path === '/api/v1/settings/ANTHROPIC_API_KEY' && (b.body as { value?: string })?.value === 'x')
    expect(put?.body).toEqual({ value: 'x', password: null })
  })
})
