import { apiState, buildGraph } from '../orchGraph'
import type { Agent, AureonApproval } from '@/types'

const agent = (id: string, p: Partial<Agent> = {}): Agent => ({
  id, name: id, icon: 'smart_toy', status: 'idle', desc: '', progress: 0, startedAt: null, last: '—', next: '—', err: null, schedule: '', cmd: '', ...p,
})
const approval = (target: string, kind = 'ai.paper_trade', status: AureonApproval['status'] = 'pending'): AureonApproval => ({
  id: 'ai:1', kind, target, summary: '', risk: 'high', reauth: 'password', at: '', status,
})
const base = { ready: null, reachable: null, integrations: null, approvals: [] as AureonApproval[] }

describe('orchestration graph (Aureon data only)', () => {
  it('no data: no agents, no lines, every system node unknown (never a fabricated ok)', () => {
    const g = buildGraph({ ...base, agents: [] })
    expect(g.edges).toEqual([])
    expect(Object.fromEntries(g.nodes.map((n) => [n.id, n.st]))).toEqual({ api: 'unknown', sch: 'unknown', gw: 'unknown', apr: 'unknown', vault: 'unknown' })
  })

  it('system nodes take the registry agent’s state; the API takes /health/ready', () => {
    const g = buildGraph({ ...base, ready: { status: 'ready' }, reachable: true, agents: [agent('scheduler', { status: 'failed' }), agent('claude', { status: 'disconnected' }), agent('coding')] })
    const st = Object.fromEntries(g.nodes.map((n) => [n.id, n.st]))
    expect(st).toMatchObject({ api: 'ok', sch: 'failed', gw: 'disconnected' })
    // scheduler and claude are drawn once, as system nodes
    expect(g.nodes.map((n) => n.id)).toEqual(['api', 'sch', 'coding', 'gw', 'apr', 'vault'])
    expect(apiState({ status: 'not_ready' }, true)).toBe('failed')
    expect(apiState(null, false)).toBe('failed')
  })

  it('gateway falls back to the Claude API integration check when the claude agent is absent', () => {
    const g = buildGraph({ ...base, agents: [], integrations: { integrations: { claude_api: { status: 'degraded' } } } })
    expect(g.nodes.find((n) => n.id === 'gw')!.st).toBe('degraded')
  })

  it('lines only from reported fields: scheduler job → agent, waiting Claude approval → approval engine', () => {
    const agents = [agent('a2'), agent('a4', { jobId: 'j1', status: 'running' }), agent('a7')]
    const g = buildGraph({ ...base, agents, approvals: [approval('a7'), approval('a2', 'github.branch.delete'), approval('a4', 'ai.x', 'approved')] })
    expect(g.edges).toEqual([['sch', 'a4', true], ['a7', 'apr', false]])
    // nothing towards the gateway or the vault: Aureon doesn't report those relationships
    expect(g.edges.some(([, t]) => t === 'gw' || t === 'vault')).toBe(false)
  })
})
