/**
 * Live build & deploy lifecycle, read from Aureon (docs: deploy progress / DevOps feed).
 *
 *   GET /api/v1/github/actions/monitor                       recent CI runs and deploys
 *   GET /api/v1/github/actions/monitor/deploys/{run}/progress stage-by-stage deploy report
 *   GET /api/v1/github/actions/monitor/deploys/{run}/logs     the deploy log
 *   GET /api/v1/devops/stream  (SSE)  /  /api/v1/devops/feed  events that say "look again"
 *
 * Nothing is estimated. A stage is running, done or failed only because the server said so;
 * the percentage is finished stages / planned stages from the server, and is null (an
 * indeterminate bar) when the server doesn't know. Success means outcome `completed`, which
 * Aureon records only after the deploy's health verification passed.
 */
import { aureon, must, type Schemas } from '@/api/client'

export type MonitorItem = Schemas['MonitorItemOut']
export type Progress = Schemas['DeployProgressOut']
export type Stage = Schemas['DeployStageOut']
export type Outcome = Progress['outcome']
export type DeployLog = Schemas['DeployLogOut']
export type FeedEvent = Schemas['EventOut']

/** `deploy:<run id>` → the run id the progress endpoints take. */
export function runIdOf(item: Pick<MonitorItem, 'id' | 'kind'>): number | null {
  if (item.kind !== 'deploy') return null
  const m = /^deploy:(\d+)$/.exec(item.id)
  return m ? Number(m[1]) : null
}

const RUNNING = new Set(['running', 'in_progress', 'queued', 'pending', 'waiting', 'requested'])
export const isActive = (i: Pick<MonitorItem, 'status'>) => RUNNING.has(String(i.status).toLowerCase())

/** Fast while something is building or deploying, slow (or stream-driven) when idle. */
export const POLL_ACTIVE_MS = 4_000
export const POLL_IDLE_MS = 30_000
/** With the event stream connected, idle polling is only a safety net. */
export const POLL_STREAM_IDLE_MS = 5 * 60_000

/** Finished stages / planned stages, from the server. null = unknown (indeterminate). */
export function percent(p: { stages_completed?: number | null; stages_total?: number | null } | null | undefined): number | null {
  if (!p || !p.stages_total) return null
  return Math.round((100 * Math.min(p.stages_completed ?? 0, p.stages_total)) / p.stages_total)
}

export type Tone = 'info' | 'ok' | 'warn' | 'bad' | 'muted'
export const OUTCOME: Record<Outcome, { tone: Tone; label: string; done: boolean }> = {
  running: { tone: 'info', label: 'Deploying', done: false },
  completed: { tone: 'ok', label: 'Deployed · health verified', done: true },
  unverified: { tone: 'warn', label: 'Deployed · health not verified', done: true },
  failed: { tone: 'bad', label: 'Deploy failed', done: true },
  rolled_back: { tone: 'bad', label: 'Deploy failed · rolled back', done: true },
  unknown: { tone: 'muted', label: 'Status unknown', done: false },
}

export const STAGE_FALLBACK: Record<Stage['name'], string> = {
  queued: 'Queued',
  pulling: 'Pulling the merge',
  validating: 'Validating',
  building: 'Building',
  migrating: 'Migrating',
  restarting: 'Restarting services',
  health_checking: 'Health check',
  verifying: 'Verifying release',
  rolling_back: 'Rolling back',
}

/** What the notice says right now, derived only from server answers. */
export interface Notice {
  id: string
  kind: 'ci' | 'deploy'
  runId: number | null
  title: string
  stage: string
  tone: Tone
  /** 0–100, or null for an indeterminate bar */
  pct: number | null
  done: boolean
  success: boolean
  repo: string | null
  branch: string | null
  environment: string | null
  sha: string | null
  message: string | null
  pr: number | null
  startedAt: string | null
  finishedAt: string | null
  error: string | null
  logs: boolean
  url: string | null
  stale: boolean
}

/** A CI run (build and tests on GitHub Actions) as a notice. */
export function ciNotice(i: MonitorItem): Notice {
  const st = String(i.status).toLowerCase()
  const concl = String(i.conclusion ?? '').toLowerCase()
  const active = isActive(i)
  const ok = !active && (concl === 'success' || st === 'success' || st === 'succeeded')
  const bad = !active && !ok && (concl === 'failure' || concl === 'cancelled' || concl === 'timed_out' || st === 'failed' || st === 'failure')
  const stage = active
    ? st === 'queued' || st === 'pending' || st === 'waiting' || st === 'requested'
      ? 'Build queued'
      : i.stage || 'Build & tests running'
    : ok
      ? 'Build & tests passed'
      : bad
        ? 'Build or tests failed'
        : 'Build finished'
  return {
    id: i.id,
    kind: 'ci',
    runId: null,
    title: i.name || 'Build',
    stage,
    tone: active ? 'info' : ok ? 'ok' : bad ? 'bad' : 'muted',
    pct: percent(i),
    done: !active,
    // a passing build is not a deployment: never shown as "deployed"
    success: false,
    repo: i.repo ?? null,
    branch: i.branch ?? null,
    environment: null,
    sha: i.sha ?? null,
    message: null,
    pr: null,
    startedAt: i.started_at ?? null,
    finishedAt: i.finished_at ?? null,
    error: i.error ?? null,
    logs: false,
    url: i.url ?? null,
    stale: !!i.stale,
  }
}

/** A deploy as a notice: the progress report when we have it, else the monitor row. */
export function deployNotice(i: MonitorItem, p: Progress | null): Notice {
  if (!p) {
    const active = isActive(i)
    return {
      ...ciNotice(i),
      kind: 'deploy',
      runId: runIdOf(i),
      title: i.name || 'Deploy',
      stage: active ? (i.stage ? STAGE_FALLBACK[i.stage as Stage['name']] ?? i.stage : 'Deploy started') : i.error ? 'Deploy failed' : 'Deploy finished',
      tone: active ? 'info' : i.error || i.rolled_back ? 'bad' : 'muted',
      // without the progress report there is no server-side health confirmation
      success: false,
    }
  }
  const o = OUTCOME[p.outcome] ?? OUTCOME.unknown
  const cur = p.current_stage ? p.stages.find((s) => s.name === p.current_stage) : null
  const failed = p.stages.find((s) => s.status === 'failed')
  const stage =
    p.outcome === 'running'
      ? cur
        ? cur.label || STAGE_FALLBACK[cur.name]
        : p.current_stage
          ? STAGE_FALLBACK[p.current_stage]
          : 'Deploy started'
      : o.label
  return {
    id: i.id,
    kind: 'deploy',
    runId: p.run_id,
    title: i.name || 'Deploy',
    stage: p.stale && p.outcome === 'running' ? stage + ' · no report from the host recently' : stage,
    tone: p.stale && p.outcome === 'running' ? 'warn' : o.tone,
    pct: p.outcome === 'completed' ? 100 : percent(p),
    done: o.done,
    success: p.outcome === 'completed',
    repo: p.repo ?? i.repo ?? null,
    branch: p.branch ?? i.branch ?? null,
    environment: p.environment || p.target || null,
    sha: p.deployed_sha || p.expected_sha || i.sha || null,
    message: null,
    pr: p.pr_number,
    startedAt: p.started_at,
    finishedAt: p.finished_at,
    error: p.failure_reason || failed?.error || null,
    logs: p.log_available,
    url: i.url ?? null,
    stale: p.stale,
  }
}

/**
 * Which item the notice follows: the newest running deploy, else the newest running build,
 * else the item that was being followed (so it stays on screen with its outcome).
 */
export function pickFollow(items: MonitorItem[], followed: string | null): string | null {
  const deploy = items.find((i) => i.kind === 'deploy' && isActive(i))
  if (deploy) return deploy.id
  const ci = items.find((i) => i.kind === 'ci' && isActive(i))
  if (ci) return ci.id
  return followed && items.some((i) => i.id === followed) ? followed : null
}

export const deploysService = {
  async monitor(limit = 12): Promise<MonitorItem[]> {
    return must(await aureon.GET('/api/v1/github/actions/monitor', { params: { query: { limit } } })).items
  },
  async progress(runId: number): Promise<Progress> {
    return must(await aureon.GET('/api/v1/github/actions/monitor/deploys/{run_id}/progress', { params: { path: { run_id: runId } } }))
  },
  async logs(runId: number): Promise<DeployLog> {
    return must(await aureon.GET('/api/v1/github/actions/monitor/deploys/{run_id}/logs', { params: { path: { run_id: runId } } }))
  },
}

export const DEPLOY_EVENTS = [
  'build.started',
  'build.completed',
  'build.failed',
  'pr.merged',
  'deployment.started',
  'deployment.completed',
  'deployment.failed',
  'deployment.rolled_back',
] as const
