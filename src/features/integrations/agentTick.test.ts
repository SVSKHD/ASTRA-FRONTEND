import { createPinia, setActivePinia } from 'pinia'
import { useWorkspace } from '@/stores/workspace'
import type { Agent } from '@/types'

const running: Agent = { id: 'coder', name: 'Coder', icon: 'code', status: 'running', desc: '', progress: 0.99, startedAt: 1, last: '—', next: '—', err: null, schedule: '', cmd: '', live: true }

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('agents tick (Aureon mode)', () => {
  it('never advances progress or marks a run finished: status comes only from Aureon', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    vi.useFakeTimers()
    const { useIntegrations } = await import('./store')
    setActivePinia(createPinia())
    const ws = useWorkspace()
    ws.agents = [running]
    const integ = useIntegrations()
    integ.startTick()
    vi.advanceTimersByTime(5_000)
    integ.stopTick()
    expect(ws.agents[0]).toMatchObject({ status: 'running', progress: 0.99 })
    expect(ws.log.filter((l) => l.type === 'agent_run')).toEqual([])
  })
})
