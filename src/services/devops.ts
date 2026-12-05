/**
 * Aureon's DevOps view (/api/v1/devops): deployments, builds and services as Aureon's
 * collector sees them. Read-only here.
 */
import { aureon, must, type Schemas } from '@/api/client'

export type Deployment = Schemas['DeploymentOut']
export type Service = Schemas['ServiceOut']

export interface DeployRow {
  id: number
  title: string
  sub: string
  st: 'ok' | 'running' | 'bad' | 'unknown'
  when: string
  url: string | null
}

const ago = (iso: string | null | undefined) => {
  if (!iso) return ''
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 6e4))
  return m < 1 ? 'just now' : m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'
}

export function toDeployRow(d: Deployment): DeployRow {
  const st: DeployRow['st'] =
    d.status === 'RUNNING' ? 'running' : d.status === 'SUCCEEDED' && d.health !== 'FAILED' ? 'ok' : d.status === 'FAILED' || d.status === 'ROLLED_BACK' || d.health === 'FAILED' ? 'bad' : 'unknown'
  const what = d.status === 'ROLLED_BACK' || d.rolled_back ? 'Rolled back' : d.status === 'SUCCEEDED' ? (d.health === 'VERIFIED' ? 'Live · verified' : 'Deployed') : d.status === 'RUNNING' ? 'Deploying…' : d.status === 'FAILED' ? 'Failed' : d.status === 'UNVERIFIED' ? 'Deployed · not verified' : 'Unknown'
  return {
    id: d.id,
    title: [d.repo || d.target || d.environment, d.branch].filter(Boolean).join(' · '),
    sub: what + (d.sha ? ' · ' + d.sha.slice(0, 7) : '') + (d.failure_reason ? ' · ' + d.failure_reason : ''),
    st,
    when: ago(d.finished_at || d.started_at),
    url: d.url,
  }
}

export const devopsService = {
  async deployments(limit = 5): Promise<DeployRow[]> {
    return must(await aureon.GET('/api/v1/devops/deployments', { params: { query: { limit } } })).items.map(toDeployRow)
  },
  async services(): Promise<Service[]> {
    return must(await aureon.GET('/api/v1/devops/services'))
  },
}
