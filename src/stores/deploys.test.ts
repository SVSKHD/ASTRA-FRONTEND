import { createPinia, setActivePinia } from 'pinia'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

async function boot(handler: (path: string) => Response) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  const paths: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const p = new URL(req.url).pathname
    paths.push(p)
    return handler(p)
  })
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  vi.stubEnv('VITE_START_SIGNED_IN', '1')
  localStorage.clear()
  setActivePinia(createPinia())
  const { useDeploys } = await import('./deploys')
  const d = useDeploys()
  await vi.advanceTimersByTimeAsync(10)
  return { d, paths }
}

describe('deploy notice store', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('turns itself off for non-admins (403) and stops polling', async () => {
    const { d, paths } = await boot(() => json({ detail: 'forbidden' }, 403))
    expect(d.state).toBe('forbidden')
    expect(d.notice).toBeNull()
    const n = paths.length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(paths.length).toBe(n)
  })

  it('follows a running deploy, polls fast while it runs, and keeps its outcome after it ends', async () => {
    let outcome: 'running' | 'completed' = 'running'
    const { d, paths } = await boot((p) => {
      if (p === '/api/v1/github/actions/monitor')
        return json({ items: [{ id: 'deploy:5', kind: 'deploy', name: 'Deploy', status: outcome === 'running' ? 'running' : 'succeeded', stages_completed: 1, stages_total: 4 }] })
      if (p.endsWith('/progress'))
        return json({
          run_id: 5, deployment_id: 1, environment: 'production', outcome, current_stage: outcome === 'running' ? 'building' : null,
          stages: [{ name: 'building', label: 'Building', status: outcome === 'running' ? 'running' : 'succeeded' }],
          stages_completed: outcome === 'running' ? 1 : 4, stages_total: 4, log_available: true, stale: false, rolled_back: false,
          started_at: '2026-12-05T10:00:00Z', branch: 'dev02', repo: 'r', expected_sha: 'abc1234', deployed_sha: null, commit_verified: null,
          failure_reason: null, finished_at: null, health_verified_at: null, pr_number: null, previous_sha: null, target: null, updated_at: null,
        })
      return json({}, 404)
    })
    expect(d.notice?.stage).toBe('Building')
    expect(d.notice?.pct).toBe(25)
    expect(d.visible).toBe(true)
    const before = paths.filter((p) => p.endsWith('/monitor')).length
    await vi.advanceTimersByTimeAsync(4_100)
    expect(paths.filter((p) => p.endsWith('/monitor')).length).toBe(before + 1)

    outcome = 'completed'
    await vi.advanceTimersByTimeAsync(4_100)
    expect(d.notice?.success).toBe(true)
    expect(d.notice?.stage).toMatch(/health verified/)

    // dismissed results don't come back
    d.dismiss()
    expect(d.visible).toBe(false)
  })

  it('dismissing a running build still shows how it ended', async () => {
    let status = 'in_progress'
    const { d } = await boot((p) =>
      p === '/api/v1/github/actions/monitor' ? json({ items: [{ id: 'ci:3', kind: 'ci', name: 'CI', status, conclusion: status === 'completed' ? 'failure' : null }] }) : json({}, 404),
    )
    expect(d.visible).toBe(true)
    d.dismiss()
    expect(d.visible).toBe(false)
    status = 'completed'
    await vi.advanceTimersByTimeAsync(4_100)
    expect(d.notice?.tone).toBe('bad')
    expect(d.visible).toBe(true)
  })
})
