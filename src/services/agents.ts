import { aureon, must, mockDelay, useMockAdapters, type Schemas } from '@/api/client'
import { fmtDuration, hm, toISO } from '@/lib/date'
import type { Agent, AgentStatus } from '@/types'

export type AureonAgent = Schemas['AgentOut']
export type SchedulerJob = Schemas['ScheduledJobOut']
export type AureonRun = Schemas['app__schemas__agents__RunOut']
export type AureonLog = Schemas['LogOut']
export type AuditEvent = Schemas['AuditEventOut']

/** UI rows for the Agents dialog's logs and history panes. */
export interface LogRow {
  t: string
  lv: string
  m: string
}
export interface RunRow {
  when: string
  dur: string
  res: string
  ok: boolean | null
}

/** One control action on an agent or its job, from Aureon's audit trail (who did what, when). */
export interface ActivityRow {
  id: number
  /** Aureon's event type, e.g. agent_paused, scheduled_job_run */
  type: string
  title: string
  by: string
  /** local 'YYYY-MM-DDTHH:MM' */
  at: string
}
const localStamp = (iso: string) => {
  const d = new Date(iso)
  return `${toISO(d)}T${hm(d)}`
}

export interface AgentsService {
  /** null in mock mode: the UI keeps its fixture agents. */
  list(signal?: AbortSignal): Promise<Agent[] | null>
  runs(id: string): Promise<RunRow[] | null>
  logs(id: string): Promise<LogRow[] | null>
  /** Audit events for this agent and its scheduler job (admin-only in Aureon); null in mock mode. */
  activity(id: string, jobId?: string | null): Promise<ActivityRow[] | null>
  pause(id: string): Promise<void>
  resume(id: string): Promise<void>
  runJob(jobId: string): Promise<void>
  pauseJob(jobId: string): Promise<void>
  resumeJob(jobId: string): Promise<void>
}

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '—'

/** Aureon's effective state (paused > stale > reported) → the UI's status. */
export function agentStatus(a: Pick<AureonAgent, 'state' | 'paused'>, job?: SchedulerJob): AgentStatus {
  if (a.paused || a.state === 'paused') return 'paused'
  const s = a.state.toLowerCase()
  if (s === 'stale') return 'disconnected'
  if (s === 'busy' || s === 'running') return 'running'
  if (s === 'error' || s === 'failed') return 'failed'
  if (s === 'stopped') return 'stopped'
  if (job?.next_run_at && !job.paused) return 'scheduled'
  return 'idle'
}

const ICONS: Record<string, string> = {
  coding: 'code', imaging: 'image', research: 'travel_explore', market_live: 'candlestick_chart', scheduler: 'schedule',
  github_webhooks: 'commit', webhook: 'webhook', voice: 'graphic_eq', mail: 'mail', backup: 'backup', sync: 'sync',
}
const iconFor = (kind: string) => ICONS[kind] || Object.entries(ICONS).find(([k]) => kind.includes(k))?.[1] || 'smart_toy'
const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** Map Aureon agents and their scheduler jobs onto the UI's Agent model. */
export function toUiAgents(agents: AureonAgent[], jobs: SchedulerJob[]): Agent[] {
  return agents.map((a) => {
    const job = jobs.find((j) => j.agent_id === a.id)
    const st = agentStatus(a, job)
    const err = (job?.last_status === 'failed' && job.last_error) || (typeof a.details?.error === 'string' ? (a.details.error as string) : null)
    return {
      id: a.id,
      name: a.name,
      icon: iconFor(a.kind),
      status: err && st === 'idle' ? 'failed' : st,
      type: titleCase(a.kind),
      desc: typeof a.details?.description === 'string' ? (a.details.description as string) : `${titleCase(a.kind)} agent${a.host ? ' on ' + a.host : ''}`,
      progress: typeof a.details?.progress === 'number' ? (a.details.progress as number) : 0,
      startedAt: st === 'running' && a.last_activity_at ? Date.parse(a.last_activity_at) : null,
      last: job?.last_run_at ? `${when(job.last_run_at)}${job.last_status ? ' · ' + job.last_status : ''}` : when(a.last_activity_at),
      next: job?.paused ? 'Paused' : when(job?.next_run_at),
      err,
      schedule: job?.cron || '',
      cmd: job?.task || '',
      // Aureon extras the UI reads when present
      jobId: job?.id ?? null,
      jobPaused: job?.paused ?? null,
      host: a.host,
      version: a.version,
      heartbeatAgo: a.seconds_since_heartbeat,
      live: true,
    }
  })
}

const toRun = (r: AureonRun): RunRow => ({
  when: when(r.started_at),
  dur: r.duration_ms != null ? fmtDuration(r.duration_ms / 6e4) : r.status === 'running' ? 'running' : '—',
  res: r.status === 'succeeded' ? 'Succeeded' : r.status === 'failed' ? 'Failed' + (r.error ? ' · ' + r.error : '') : titleCase(r.status),
  ok: r.status === 'succeeded' ? true : r.status === 'failed' ? false : null,
})
const toLog = (l: AureonLog): LogRow => ({
  t: new Date(l.created_at).toLocaleTimeString(undefined, { hour12: false }),
  lv: l.level.toUpperCase(),
  m: l.message,
})

const AUDIT_TITLE: Record<string, string> = {
  agent_paused: 'Paused',
  agent_resumed: 'Resumed',
  scheduled_job_run: 'Run requested (scheduler job)',
  scheduled_job_pause: 'Scheduler job paused',
  scheduled_job_resume: 'Scheduler job resumed',
}
/** Keep only the audit events about this agent (details.agent_id) or its job (details.job_id). */
export function toActivity(events: AuditEvent[], id: string, jobId?: string | null): ActivityRow[] {
  return events
    .filter((e) => e.details?.agent_id === id || (!!jobId && e.details?.job_id === jobId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .map((e) => ({
      id: e.id,
      type: e.event_type,
      title: AUDIT_TITLE[e.event_type] || titleCase(e.event_type),
      by: e.actor_email || 'Aureon',
      at: localStamp(e.created_at),
    }))
}

const live: AgentsService = {
  async list(signal) {
    const [agents, jobs] = await Promise.all([
      aureon.GET('/api/agents', { signal }).then(must),
      // jobs are admin-only; a non-admin still sees agents
      aureon.GET('/api/scheduler/jobs', { signal }).then((r) => (r.response.ok ? (r.data ?? []) : [])),
    ])
    return toUiAgents(agents.agents, jobs)
  },
  async runs(id) {
    const page = must(await aureon.GET('/api/agents/{agent_id}/runs', { params: { path: { agent_id: id }, query: { limit: 20 } } }))
    return page.items.map(toRun)
  },
  async logs(id) {
    const page = must(await aureon.GET('/api/agents/{agent_id}/logs', { params: { path: { agent_id: id }, query: { limit: 100 } } }))
    return page.items.map(toLog).reverse()
  },
  async activity(id, jobId) {
    const read = async (prefix: string) =>
      must(await aureon.GET('/api/v1/audit/events', { params: { query: { event_type: prefix, limit: 200 } } })).items
    const [agentEv, jobEv] = await Promise.all([read('agent_'), jobId ? read('scheduled_job_') : Promise.resolve([])])
    return toActivity([...agentEv, ...jobEv], id, jobId)
  },
  async pause(id) {
    must(await aureon.POST('/api/agents/{agent_id}/pause', { params: { path: { agent_id: id } } }))
  },
  async resume(id) {
    must(await aureon.POST('/api/agents/{agent_id}/resume', { params: { path: { agent_id: id } } }))
  },
  async runJob(jobId) {
    must(await aureon.POST('/api/scheduler/jobs/{job_id}/run', { params: { path: { job_id: jobId } } }))
  },
  async pauseJob(jobId) {
    must(await aureon.POST('/api/scheduler/jobs/{job_id}/pause', { params: { path: { job_id: jobId } } }))
  },
  async resumeJob(jobId) {
    must(await aureon.POST('/api/scheduler/jobs/{job_id}/resume', { params: { path: { job_id: jobId } } }))
  },
}

const ok = async () => void (await mockDelay(400))
const mock: AgentsService = {
  list: async () => null,
  runs: async () => null,
  logs: async () => null,
  activity: async () => null,
  pause: ok, resume: ok, runJob: ok, pauseJob: ok, resumeJob: ok,
}

export const agentsService: AgentsService = useMockAdapters() ? mock : live
