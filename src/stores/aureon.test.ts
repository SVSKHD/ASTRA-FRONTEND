import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

describe('Aureon integrations load lazily', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('reads only health after sign-in, and each integration when its dialog opens', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const paths: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init)
      const p = new URL(req.url).pathname
      paths.push(p)
      const body = p === '/api/agents' ? { agents: [] } : p === '/api/scheduler/jobs' ? [] : p === '/api/v1/settings' ? { settings: [], categories: [], encryption_ready: true, tests: {} } : { status: 'ok', checks: {} }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    vi.stubEnv('VITE_START_SIGNED_IN', '1')
    setActivePinia(createPinia())
    const { useAureon } = await import('./aureon')
    const { useUi } = await import('./ui')
    useAureon()
    const ui = useUi()
    await vi.advanceTimersByTimeAsync(10)
    expect([...new Set(paths)].sort()).toEqual(['/api/health/ready', '/api/v1/system/integrations'])

    paths.length = 0
    ui.open('agents')
    await nextTick()
    await vi.advanceTimersByTimeAsync(10)
    expect(paths.sort()).toEqual(['/api/agents', '/api/scheduler/jobs'])

    // polls only while the dialog is open
    paths.length = 0
    await vi.advanceTimersByTimeAsync(15_100)
    expect(paths.filter((p) => p === '/api/agents')).toHaveLength(1)
    ui.close('agents')
    await nextTick()
    paths.length = 0
    await vi.advanceTimersByTimeAsync(45_000)
    expect(paths.filter((p) => p === '/api/agents')).toHaveLength(0)
    expect(paths.filter((p) => p === '/api/v1/settings')).toHaveLength(0)
  })
})
