import { api, useMockAdapters, mockDelay } from '@/api/client'

/** Aureon AgentOut. State precedence: paused > stale > idle/busy/error/stopped. */
export interface AureonAgent {
  id: string
  name: string
  kind: string
  state: 'idle' | 'busy' | 'error' | 'stopped' | 'paused' | 'stale'
  version: string | null
  host: string | null
  heartbeat_at: string | null
  details: Record<string, unknown>
}
export interface AureonRun {
  id: string
  status: 'running' | 'succeeded' | 'failed' | 'cancelled'
  started_at: string
  finished_at: string | null
  error: string | null
}
export interface SchedulerJob {
  id: string
  agent_id: string | null
  cron: string
  next_run_at: string | null
  retries: number
  last_error: string | null
  running: boolean
  paused: boolean
}
export interface Page<T> {
  items: T[]
  total: number
}

export interface AgentsService {
  list(signal?: AbortSignal): Promise<AureonAgent[]>
  runs(id: string, status?: AureonRun['status']): Promise<Page<AureonRun>>
  logs(id: string, level?: string): Promise<Page<{ at: string; level: string; msg: string; run_id?: string }>>
  pause(id: string): Promise<void>
  resume(id: string): Promise<void>
  jobs(): Promise<SchedulerJob[]>
  runJob(id: string): Promise<void>
  pauseJob(id: string): Promise<void>
  resumeJob(id: string): Promise<void>
}

const aureon: AgentsService = {
  list: async (signal) => (await api.get<{ agents: AureonAgent[] }>('/agents', { signal })).agents,
  runs: (id, status) => api.get(`/agents/${id}/runs`, { query: { status } }),
  logs: (id, level) => api.get(`/agents/${id}/logs`, { query: { level } }),
  pause: (id) => api.post(`/agents/${id}/pause`),
  resume: (id) => api.post(`/agents/${id}/resume`),
  jobs: () => api.get('/scheduler/jobs'),
  runJob: (id) => api.post(`/scheduler/jobs/${id}/run`),
  pauseJob: (id) => api.post(`/scheduler/jobs/${id}/pause`),
  resumeJob: (id) => api.post(`/scheduler/jobs/${id}/resume`),
}

/** The agent UI runs on the workspace store's fixture agents in mock mode; these just simulate latency. */
const ok = async () => {
  await mockDelay(400)
}
const mock: AgentsService = {
  list: async () => [],
  runs: async () => ({ items: [], total: 0 }),
  logs: async () => ({ items: [], total: 0 }),
  pause: ok, resume: ok, jobs: async () => [], runJob: ok, pauseJob: ok, resumeJob: ok,
}

export const agentsService: AgentsService = useMockAdapters() ? mock : aureon
