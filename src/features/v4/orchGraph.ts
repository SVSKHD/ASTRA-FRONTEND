import { sectionState, type Integrations, type Readiness } from '@/services/health'
import type { Agent, AureonApproval } from '@/types'

/**
 * The orchestration graph, built only from what Aureon reports. Nothing here is a sample:
 *
 * - Agents: GET /api/agents (registry). The Scheduler and the Claude gateway register there
 *   themselves (ids `scheduler` and `claude`, app/agents/registry.py), so their nodes take that
 *   agent's real state; when they are missing the state is `unknown`.
 * - Aureon API: GET /api/health/ready (`ready` → ok, any other answer → failed, none → unknown).
 * - Approval engine and settings vault have no health endpoint: always `unknown`.
 * - Lines: scheduler → agent when a scheduler job names that agent (`jobId`); agent → approval
 *   engine when a pending Claude approval names that agent. Aureon reports no other relationship
 *   (no per-agent gateway calls, no vault reads), so none is drawn.
 */
export type NodeState = Agent['status'] | 'ok' | 'degraded' | 'unknown'

export interface GNode {
  id: string
  x: number
  y: number
  l: string
  i: string
  sub: string
  st: NodeState
  a?: Agent
}
export type GEdge = [from: string, to: string, active: boolean]

export interface GraphInput {
  agents: Agent[]
  /** null: Aureon hasn't answered (or mock mode) */
  ready: Readiness | null
  reachable: boolean | null
  integrations: Integrations | null
  approvals: AureonApproval[]
}

/** Registry ids of the system agents drawn as fixed nodes. */
export const SYSTEM_AGENT: Record<'sch' | 'gw', string> = { sch: 'scheduler', gw: 'claude' }

export function apiState(ready: Readiness | null, reachable: boolean | null): NodeState {
  if (reachable === false) return 'failed'
  if (!ready) return 'unknown'
  return ready.status === 'ready' || ready.status === 'ok' ? 'ok' : 'failed'
}

function gatewayState(a: Agent | undefined, integ: Integrations | null): NodeState {
  if (a) return a.status
  const s = sectionState(integ?.integrations?.claude_api)
  return s === 'connected' ? 'ok' : s === 'degraded' ? 'degraded' : s === 'failed' ? 'failed' : 'unknown'
}

export function buildGraph(inp: GraphInput): { nodes: GNode[]; edges: GEdge[] } {
  const sys = new Set(Object.values(SYSTEM_AGENT))
  const schAgent = inp.agents.find((a) => a.id === SYSTEM_AGENT.sch)
  const gwAgent = inp.agents.find((a) => a.id === SYSTEM_AGENT.gw)
  const ag = inp.agents.filter((a) => !sys.has(a.id))
  const n = ag.length
  const nodes: GNode[] = [
    { id: 'api', x: 13, y: 30, l: 'Aureon API', i: 'dns', sub: 'FastAPI · /api', st: apiState(inp.ready, inp.reachable) },
    { id: 'sch', x: 13, y: 70, l: 'Scheduler', i: 'schedule', sub: 'Cron jobs', st: schAgent ? schAgent.status : 'unknown', a: schAgent },
    ...ag.map((a, i) => ({ id: a.id, x: 50, y: n === 1 ? 50 : 7 + i * (86 / Math.max(1, n - 1)), l: a.name, i: a.icon, sub: a.type || '', st: a.status, a })),
    { id: 'gw', x: 85, y: 22, l: 'Claude gateway', i: 'neurology', sub: 'AI provider', st: gatewayState(gwAgent, inp.integrations), a: gwAgent },
    { id: 'apr', x: 85, y: 52, l: 'Approval engine', i: 'verified', sub: 'Human sign-off', st: 'unknown' },
    { id: 'vault', x: 85, y: 82, l: 'Settings vault', i: 'key', sub: 'Scoped secrets', st: 'unknown' },
  ]
  const waiting = new Set(inp.approvals.filter((x) => x.status === 'pending' && x.kind.startsWith('ai.')).map((x) => x.target))
  const edges: GEdge[] = []
  for (const a of ag) {
    if (a.jobId || a.schedule) edges.push(['sch', a.id, a.status === 'running'])
    if (waiting.has(a.id)) edges.push([a.id, 'apr', false])
  }
  return { nodes, edges }
}
