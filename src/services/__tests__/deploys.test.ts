import { ciNotice, deployNotice, percent, pickFollow, runIdOf, type MonitorItem, type Progress } from '../deploys'

const item = (o: Partial<MonitorItem>): MonitorItem => ({ id: 'deploy:7', kind: 'deploy', name: 'Deploy', status: 'running', ...o }) as MonitorItem
const prog = (o: Partial<Progress>): Progress =>
  ({
    run_id: 7, deployment_id: 1, environment: 'production', outcome: 'running', current_stage: 'building', stages_completed: 2, stages_total: 6,
    stages: [
      { name: 'pulling', label: 'Pull', status: 'succeeded' },
      { name: 'validating', label: 'Validate', status: 'succeeded' },
      { name: 'building', label: 'Build images', status: 'running' },
    ],
    branch: 'dev02', repo: 'SVSKHD/ASTRA-FRONTEND', expected_sha: 'abcdef1234', deployed_sha: null, commit_verified: null, failure_reason: null,
    finished_at: null, health_verified_at: null, log_available: true, pr_number: 12, previous_sha: null, rolled_back: false, stale: false,
    started_at: '2026-12-05T10:00:00Z', target: null, updated_at: null,
    ...o,
  }) as Progress

describe('deploy lifecycle (server truth only)', () => {
  it('reads the run id only from deploy items', () => {
    expect(runIdOf({ id: 'deploy:42', kind: 'deploy' })).toBe(42)
    expect(runIdOf({ id: 'ci:42', kind: 'ci' })).toBeNull()
  })

  it('percent is finished/planned stages, null when unknown', () => {
    expect(percent({ stages_completed: 2, stages_total: 6 })).toBe(33)
    expect(percent({ stages_completed: 9, stages_total: 6 })).toBe(100)
    expect(percent({ stages_completed: 0, stages_total: 0 })).toBeNull()
    expect(percent(null)).toBeNull()
  })

  it('shows the server’s current stage while running', () => {
    const n = deployNotice(item({}), prog({}))
    expect(n.stage).toBe('Build images')
    expect(n.pct).toBe(33)
    expect(n.done).toBe(false)
    expect(n.success).toBe(false)
    expect(n.pr).toBe(12)
  })

  it('reports success only for outcome completed (health verified)', () => {
    expect(deployNotice(item({ status: 'succeeded' }), prog({ outcome: 'completed', stages_completed: 6 })).success).toBe(true)
    const unverified = deployNotice(item({ status: 'succeeded' }), prog({ outcome: 'unverified' }))
    expect(unverified.success).toBe(false)
    expect(unverified.tone).toBe('warn')
    // without a progress report there is no health confirmation at all
    expect(deployNotice(item({ status: 'succeeded' }), null).success).toBe(false)
    // a green CI run is never a deployment
    expect(ciNotice(item({ kind: 'ci', id: 'ci:1', status: 'completed', conclusion: 'success' })).success).toBe(false)
  })

  it('surfaces failures with the server’s reason', () => {
    const n = deployNotice(item({ status: 'failed' }), prog({ outcome: 'rolled_back', failure_reason: 'health check failed', rolled_back: true }))
    expect(n.tone).toBe('bad')
    expect(n.done).toBe(true)
    expect(n.error).toBe('health check failed')
  })

  it('flags a running deploy whose host went quiet', () => {
    const n = deployNotice(item({}), prog({ stale: true }))
    expect(n.tone).toBe('warn')
    expect(n.stage).toMatch(/no report/)
  })

  it('names CI stages from the server status', () => {
    expect(ciNotice(item({ kind: 'ci', id: 'ci:1', status: 'queued' })).stage).toBe('Build queued')
    expect(ciNotice(item({ kind: 'ci', id: 'ci:1', status: 'in_progress' })).stage).toBe('Build & tests running')
    expect(ciNotice(item({ kind: 'ci', id: 'ci:1', status: 'completed', conclusion: 'failure' })).tone).toBe('bad')
  })

  it('follows a running deploy first, then a running build, then the one already followed', () => {
    const ci = item({ id: 'ci:1', kind: 'ci', status: 'in_progress' })
    const dep = item({ id: 'deploy:9', status: 'running' })
    const old = item({ id: 'deploy:8', status: 'succeeded' })
    expect(pickFollow([ci, dep, old], null)).toBe('deploy:9')
    expect(pickFollow([ci, old], null)).toBe('ci:1')
    expect(pickFollow([old], 'deploy:8')).toBe('deploy:8')
    // never resurrects an old, unfollowed result
    expect(pickFollow([old], null)).toBeNull()
  })
})
