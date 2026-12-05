/** A production build (Aureon adapters) must never show prototype records. */
import { createPinia, setActivePinia } from 'pinia'

async function prod() {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  setActivePinia(createPinia())
  return {
    ws: (await import('./workspace')).useWorkspace(),
    mail: (await import('./mail')).useMail(),
    auth: (await import('./auth')).useAuth(),
    v4: (await import('@/features/v4/store')).useV4(),
  }
}
afterEach(() => vi.unstubAllEnvs())

describe('production data', () => {
  it('starts with no fixture records anywhere', async () => {
    const { ws, mail, auth, v4 } = await prod()
    expect([ws.tasks, ws.notes, ws.reminders, ws.events, ws.log, ws.agents, ws.repos, ws.keys].map((x) => x.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    expect(mail.supported).toBe(false)
    expect(mail.suggestions).toEqual([])
    expect(mail.mail.accts).toEqual([])
    expect(v4.approvals).toEqual([])
    expect(auth.email).toBe('')
  })
  it('defaults production builds to Aureon', async () => {
    vi.resetModules()
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_ADAPTER', undefined as unknown as string)
    const { useMockAdapters } = await import('@/api/client')
    expect(useMockAdapters()).toBe(false)
  })
})

describe('connection summary', () => {
  it('only says the backend is unreachable when Aureon itself is down', async () => {
    vi.resetModules()
    setActivePinia(createPinia())
    const { useConnection } = await import('./connection')
    const { useAuth } = await import('./auth')
    useAuth().bootAt = Date.now() - 1e4
    const c = useConnection()
    expect(c.summary.i).toBe('cloud_done')
    c.offline = true // mock-mode preview: Aureon down
    expect(c.summary).toMatchObject({ i: 'cloud_off', l: 'backend unreachable', bad: true })
  })
})
