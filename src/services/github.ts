import { aureon, must, useMockAdapters, type Schemas } from '@/api/client'
import type { Repo } from '@/types'

/** Aureon's GitHub module (/api/v1/github). Credentials stay on the server. */
export type GithubConnection = Schemas['ConnectionOut']
export interface GithubService {
  /** null in mock mode */
  connection(): Promise<GithubConnection | null>
  check(): Promise<GithubConnection | null>
  /** null in mock mode: the UI keeps fixture repos */
  repositories(q?: string): Promise<Repo[] | null>
  /** Rows for a repository detail pane, from the live GitHub endpoints. */
  pane(repo: Repo, pane: GhLivePane): Promise<PaneRow[]>
  /** PATCH repository settings (visibility, archived, default branch…) */
  updateSettings(repo: Repo, body: Schemas['RepoSettingsUpdate']): Promise<void>
  /** Latest commits on "owner/name" (project timelines). [] in mock mode. */
  recentCommits(repo: string, n?: number): Promise<{ sha: string; msg: string; at: string; author: string; url: string | null }[]>
  /** Every branch of a repository (name, head sha, protected). */
  branches(repo: Repo): Promise<{ name: string; sha: string | null; protected: boolean }[]>
  /** The last `n` commit shas on a branch, newest first (to see where it grew from). */
  branchCommits(repo: Repo, branch: string, n?: number, signal?: AbortSignal): Promise<string[]>
  /**
   * Ask Aureon to delete a branch. Aureon gates it: the request waits in the approvals inbox and
   * the branch is deleted only after it is approved there.
   */
  deleteBranch(repo: Repo, branch: string): Promise<{ approvalId: string; status: string; expiresAt: string }>
  /** Aureon has no create-branch endpoint yet: false until its API offers one. */
  readonly canCreateBranch: boolean
}

export type GhLivePane = 'activity' | 'files' | 'branches' | 'commits' | 'pulls' | 'issues' | 'actions' | 'settings'
export interface PaneRow {
  icon: string
  title: string
  sub: string
  right: string
  c: string
  url?: string | null
}

const short = (iso: string | null | undefined) => {
  if (!iso) return ''
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 6e4))
  return m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : m < 10080 ? Math.round(m / 1440) + 'd' : m < 43200 ? Math.round(m / 10080) + 'w' : Math.round(m / 43200) + 'mo'
}
const OK = 'var(--ok)', BAD = 'var(--bad)', WARN = 'var(--warn)', T2 = 'var(--text2)', T3 = 'var(--text3)', MERGED = 'oklch(.6 .17 295)'
const R = (icon: string, title: string, sub: string, right = '', c = T2, url?: string | null): PaneRow => ({ icon, title, sub, right, c, url })
const runRow = (x: Schemas['app__schemas__github_actions__RunOut']) => {
  const done = x.status === 'completed'
  const ok = x.conclusion === 'success'
  return R(
    !done ? 'progress_activity' : ok ? 'check_circle' : x.conclusion === 'cancelled' || x.conclusion === 'skipped' ? 'block' : 'cancel',
    (x.name || 'Workflow') + (x.branch ? ' · ' + x.branch : ''),
    !done ? 'In progress' : (x.conclusion ? x.conclusion[0].toUpperCase() + x.conclusion.slice(1) : 'Completed') + (x.event ? ' · ' + x.event : ''),
    short(x.updated_at || x.created_at),
    !done ? WARN : ok ? OK : x.conclusion === 'cancelled' || x.conclusion === 'skipped' ? T3 : BAD,
    x.html_url,
  )
}

type RepoOut = Schemas['RepositoryOut']
const rel = (mins: number) =>
  mins < 60 ? `${Math.max(1, mins)} min ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : mins < 2880 ? 'Yesterday' : mins < 43200 ? `${Math.round(mins / 1440)} days ago` : new Date(Date.now() - mins * 6e4).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })

export function toUiRepo(r: RepoOut): Repo {
  const mins = r.pushed_at ? Math.max(0, Math.round((Date.now() - Date.parse(r.pushed_at)) / 6e4)) : 525600
  return {
    id: r.full_name,
    name: r.name,
    owner: r.owner,
    vis: r.private ? 'private' : 'public',
    branch: r.default_branch || 'main',
    mins,
    upd: r.pushed_at ? rel(mins) : '—',
    // CI status comes from the actions endpoints per repo; the list has none
    status: 'none',
    // Aureon acts with its own token on allowed repos
    perm: 'write',
    archived: r.archived,
    desc: r.description || '',
    lang: '',
    url: r.html_url,
    live: true,
  }
}

const path = (r: Repo) => ({ owner: r.owner || '', repo: r.name })

const live: GithubService = {
  // POST …/branches is not in Aureon's API (src/api/openapi.json); create stays hidden until it is
  canCreateBranch: false,
  async branches(r) {
    return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/branches', { params: { path: path(r) } })).map((b) => ({ name: b.name, sha: b.sha, protected: b.protected }))
  },
  async branchCommits(r, branch, n = 50, signal) {
    const out = must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/commits', { params: { path: path(r), query: { sha: branch, per_page: n } }, signal }))
    return out.map((c) => c.sha)
  },
  async deleteBranch(r, branch) {
    const g = must(await aureon.DELETE('/api/v1/github/repositories/{owner}/{repo}/branches/{branch}', { params: { path: { ...path(r), branch } } }))
    return { approvalId: g.approval_id, status: g.status, expiresAt: g.expires_at }
  },
  async recentCommits(full, n = 20) {
    const [owner, repo] = full.split('/')
    const r = must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/commits', { params: { path: { owner, repo }, query: { per_page: n } } }))
    return r.map((c) => ({ sha: c.sha, msg: c.message.split('\n')[0], at: c.committed_at || c.authored_at || '', author: c.author_login || c.author_name || '', url: c.html_url ?? null }))
  },
  async updateSettings(r, body) {
    must(await aureon.PATCH('/api/v1/github/repositories/{owner}/{repo}/settings', { params: { path: path(r) }, body }))
  },
  async pane(r, pane) {
    const params = { path: path(r) }
    switch (pane) {
      case 'files': {
        const t = must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/tree', { params }))
        return t.entries
          .slice()
          .sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'tree' ? -1 : 1))
          .slice(0, 60)
          .map((e) => R(e.type === 'tree' ? 'folder' : 'description', e.path + (e.type === 'tree' ? '/' : ''), e.type === 'tree' ? 'Folder' : e.size != null ? `${Math.max(1, Math.round(e.size / 1024))} KB` : 'File'))
      }
      case 'branches':
        return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/branches', { params })).map((b) =>
          R('call_split', b.name, (b.name === r.branch ? 'Default' : 'Branch') + (b.protected ? ' · protected' : ''), b.sha ? b.sha.slice(0, 7) : '', b.name === r.branch ? OK : T2),
        )
      case 'commits':
        return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/commits', { params: { ...params, query: { per_page: 30 } } })).map((c) =>
          R('commit', c.message.split('\n')[0], c.sha.slice(0, 7) + ' · ' + (c.author_login || c.author_name || 'unknown') + ' · ' + short(c.committed_at || c.authored_at), '', T2, c.html_url),
        )
      case 'pulls':
        return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/pulls', { params: { ...params, query: { state: 'all', per_page: 30 } } })).items.map((x) =>
          R('merge', `#${x.number} ${x.title}`, x.merged ? 'Merged' : x.draft ? 'Draft' : x.state === 'open' ? 'Open' + (x.requested_reviewers.length ? ' · review requested' : '') : 'Closed', short(x.updated_at), x.merged ? MERGED : x.draft ? T3 : x.state === 'open' ? OK : T3, x.html_url),
        )
      case 'issues':
        return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/issues', { params: { ...params, query: { state: 'all', per_page: 30 } } })).items
          .filter((x) => !x.is_pull_request)
          .map((x) => R(x.state === 'open' ? 'adjust' : 'check_circle', `#${x.number} ${x.title}`, [...x.labels.slice(0, 2), x.state].join(' · '), short(x.updated_at), x.state === 'open' ? OK : T3, x.html_url))
      case 'actions':
        return must(await aureon.GET('/api/v1/github/repositories/{owner}/{repo}/actions/runs', { params: { ...params, query: { per_page: 20 } } })).items.map(runRow)
      case 'settings':
        return [
          R('call_split', 'Default branch', r.branch),
          R(r.vis === 'private' ? 'lock' : 'public', 'Visibility', r.vis === 'private' ? 'Private' : 'Public'),
          R('inventory_2', 'Archived', r.archived ? 'Yes' : 'No'),
          R('link', 'On GitHub', r.url ? String(r.url) : '—', '', T2, r.url ? String(r.url) : null),
        ]
      default: {
        // activity: latest commits and workflow runs, newest first
        const [commits, runs] = await Promise.all([
          aureon.GET('/api/v1/github/repositories/{owner}/{repo}/commits', { params: { ...params, query: { per_page: 5 } } }).then(must),
          aureon.GET('/api/v1/github/repositories/{owner}/{repo}/actions/runs', { params: { ...params, query: { per_page: 5 } } }).then((x) => (x.response.ok ? (x.data?.items ?? []) : [])),
        ])
        const rows = [
          ...commits.map((c) => ({ at: c.committed_at || c.authored_at || '', row: R('commit', c.message.split('\n')[0], (c.author_login || c.author_name || 'unknown') + ' · ' + c.sha.slice(0, 7), short(c.committed_at), T2, c.html_url) })),
          ...runs.map((x) => ({ at: x.updated_at || x.created_at || '', row: runRow(x) })),
        ]
        return rows.sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.row)
      }
    }
  },
  connection: async () => must(await aureon.GET('/api/v1/github/connection')),
  check: async () => must(await aureon.POST('/api/v1/github/connection/check')),
  async repositories(q) {
    const page = must(await aureon.GET('/api/v1/github/repositories', { params: { query: { limit: 100, q: q || undefined } } }))
    return page.items.map(toUiRepo)
  },
}
/* ---------- mock adapter (development and tests only): a small sample history ---------- */
const T = Array.from({ length: 40 }, (_, i) => 't' + String(i).padStart(2, '0') + 'c0ffee')
const MOCK_BRANCHES = (def: string) => ({
  [def]: { sha: T[0], protected: true, commits: T },
  develop: { sha: 'd2', protected: false, commits: ['d2', 'd1', 'd0', ...T.slice(1)] },
  'feat/glass-tokens': { sha: 'g4', protected: false, commits: ['g4', 'g3', 'g2', 'g1', 'g0', 'd2', 'd1', 'd0', ...T.slice(1)] },
  'fix/retry-backoff': { sha: 'r1', protected: false, commits: ['r1', 'r0', ...T.slice(4)] },
  'release/1.2': { sha: T[6], protected: true, commits: T.slice(6) },
  'feat/sheet-grip': { sha: 's6', protected: false, commits: ['s6', 's5', 's4', 's3', 's2', 's1', 's0', ...T.slice(2)] },
})
const mock: GithubService = {
  connection: async () => null, check: async () => null, repositories: async () => null, pane: async () => [], updateSettings: async () => {}, recentCommits: async () => [],
  canCreateBranch: false,
  async branches(r) {
    await new Promise((res) => setTimeout(res, 200))
    return Object.entries(MOCK_BRANCHES(r.branch)).map(([name, b]) => ({ name, sha: b.sha, protected: b.protected }))
  },
  async branchCommits(r, branch) {
    return (MOCK_BRANCHES(r.branch) as Record<string, { commits: string[] }>)[branch]?.commits ?? []
  },
  async deleteBranch() {
    await new Promise((res) => setTimeout(res, 200))
    return { approvalId: 'mock-approval', status: 'pending', expiresAt: new Date(Date.now() + 3600_000).toISOString() }
  },
}
export const githubService: GithubService = useMockAdapters() ? mock : live
