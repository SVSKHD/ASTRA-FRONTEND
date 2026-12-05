import { toDeployRow, type Deployment } from './devops'

const d = (o: Partial<Deployment>): Deployment =>
  ({ id: 1, repo: 'SVSKHD/ASTRA-FRONTEND', branch: 'dev02', environment: 'production', status: 'SUCCEEDED', health: 'VERIFIED', sha: 'abcdef1234', started_at: new Date().toISOString(), finished_at: new Date().toISOString(), rolled_back: false, source: 'server', failure_reason: null, url: null, target: null, ...o }) as Deployment

describe('deployments', () => {
  it('reads Aureon deployment states', () => {
    expect(toDeployRow(d({}))).toMatchObject({ title: 'SVSKHD/ASTRA-FRONTEND · dev02', sub: 'Live · verified · abcdef1', st: 'ok' })
    expect(toDeployRow(d({ status: 'ROLLED_BACK', rolled_back: true, failure_reason: 'smoke check' }))).toMatchObject({ st: 'bad', sub: 'Rolled back · abcdef1 · smoke check' })
    expect(toDeployRow(d({ status: 'RUNNING' })).st).toBe('running')
  })
})
