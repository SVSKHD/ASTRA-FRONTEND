/** Observatory store: period scope, section loads, the operations re-read when the trace moves, and the route. */
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useRuntime } from '@/features/runtime/store'
import { observatoryService } from '@/services/observatory'
import { runtimeService } from '@/services/runtime'
import { OPS_REFRESH_MS, periodQuery, useObservatory } from '../store'
import { operation, runOperations, runtimeRun, unmeasuredAnalytics } from './fixtures'

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => {
  useObservatory().closeRun()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('observatory store', () => {
  it('a period is a `since` relative to now; All sends none', () => {
    const now = Date.now()
    expect(periodQuery('all', now)).toEqual({})
    expect(Date.parse(periodQuery('7d', now).since!)).toBe(now - 7 * 864e5)
  })
  it('loads each section’s reads once; a new period reads again with its scope', async () => {
    const an = vi.spyOn(observatoryService, 'analytics').mockResolvedValue(unmeasuredAnalytics())
    const calls = vi.spyOn(observatoryService, 'aiCalls').mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 })
    const obs = useObservatory()
    obs.section = 'usage'
    await obs.loadSection('usage')
    await obs.loadSection('reuse')
    expect(an).toHaveBeenCalledTimes(1)
    expect(obs.aiCalls.status).toBe('empty')
    await obs.setPeriod('all')
    expect(an).toHaveBeenCalledTimes(2)
    expect(an.mock.calls[1][0]).toEqual({})
    expect(calls.mock.calls[1][0]).toEqual({ limit: 20, offset: 0 })
  })
  it('Resources reads the storage status once with the analytics; refresh reads it again', async () => {
    vi.spyOn(observatoryService, 'analytics').mockResolvedValue(unmeasuredAnalytics())
    const ready = { enabled: true, available: true, code: 'ok', message: 'available', root: null, free_bytes: null, total_bytes: null, max_object_bytes: 1, quota_bytes_per_agent: 1, retention_days: 90, usage: [] }
    const st = vi.spyOn(observatoryService, 'storage').mockResolvedValue(ready)
    const obs = useObservatory()
    await obs.loadSection('reuse')
    expect(st).not.toHaveBeenCalled()
    await obs.loadSection('resources')
    await obs.loadSection('resources')
    expect(st).toHaveBeenCalledTimes(1)
    expect(obs.storage.status).toBe('ready')
    obs.section = 'resources'
    await obs.refresh()
    expect(st).toHaveBeenCalledTimes(2)
  })
  it('null from the service is "not connected", never empty', async () => {
    vi.spyOn(observatoryService, 'failures').mockResolvedValue(null)
    const obs = useObservatory()
    await obs.loadSection('failures')
    expect(obs.failures).toMatchObject({ status: 'error', code: 'not_connected' })
  })
  it('new trace events re-read the operations quietly, keeping the last good answer on a failure', async () => {
    vi.useFakeTimers()
    const ops = vi.spyOn(observatoryService, 'operations').mockResolvedValue(runOperations([operation('python', 'Ran.')]))
    vi.spyOn(runtimeService, 'run').mockImplementation(async (id) => runtimeRun(id, { status: 'succeeded' }))
    vi.spyOn(runtimeService, 'events').mockResolvedValue({ items: [], last_id: null })
    vi.spyOn(runtimeService, 'graph').mockResolvedValue(null)
    const obs = useObservatory()
    const rt = useRuntime()
    const id = crypto.randomUUID()
    obs.selectRun(id)
    await flushPromises()
    expect(obs.operations.status).toBe('ready')
    expect(ops).toHaveBeenCalledTimes(1)
    ops.mockRejectedValueOnce(Object.assign(new TypeError('offline')))
    rt.events = [{ id: 1 } as never]
    await flushPromises()
    vi.advanceTimersByTime(OPS_REFRESH_MS)
    await flushPromises()
    expect(ops).toHaveBeenCalledTimes(2)
    expect(obs.operations.status).toBe('ready')
    expect(obs.opsRefreshError).toMatchObject({ code: 'network' })
  })
})

describe('/observatory', () => {
  const load = async (path: string) => {
    vi.resetModules()
    history.replaceState(null, '', path)
    return (await import('../route')).useObservatoryRoute()
  }
  afterEach(() => history.replaceState(null, '', '/'))
  it('opens by address, from the menu, and leaving returns to the workspace', async () => {
    const r = await load('/observatory')
    expect(r.open.value).toBe(true)
    r.leave()
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
    r.enter()
    expect([r.open.value, location.pathname]).toEqual([true, '/observatory'])
  })
})
