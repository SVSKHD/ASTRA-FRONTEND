import type { Repo } from '@/types'
import type { GhPane } from './store'

export interface GhRow {
  icon: string
  title: string
  sub: string
  right: string
  c: string
}

/** Sample rows for each repository pane (prototype `ghRows`). */
export function ghRows(r: Repo, p: GhPane): GhRow[] {
  const ok = 'var(--ok)', bad = 'var(--bad)', wn = 'var(--warn)', t3 = 'var(--text3)'
  const R = (icon: string, title: string, sub: string, right?: string, c?: string): GhRow => ({ icon, title, sub, right: right || '', c: c || 'var(--text2)' })
  const fail = r.status === 'failing'
  switch (p) {
    case 'files':
      return ([
        ['folder', 'src/', 'feat: glass tokens', '2h'],
        ['folder', 'public/', 'chore: compress images', '1d'],
        ['folder', '.github/workflows/', 'ci: cache dependencies', '3d'],
        ['description', 'package.json', 'chore: bump deps', '6d'],
        ['description', 'README.md', 'docs: local setup', '2w'],
        ['description', 'tsconfig.json', 'build: strict mode', '1mo'],
      ] as const).map((x) => R(x[0], x[1], x[2], x[3]))
    case 'branches':
      return ([
        [r.branch, 'Default · protected', '2h', ok],
        ['develop', '3 ahead, 1 behind', '5h'],
        ['feat/glass-tokens', '12 ahead', '1d', wn],
        ['fix/retry-backoff', '2 ahead', '4d'],
      ] as [string, string, string, string?][]).map((x) => R('call_split', ...x))
    case 'commits':
      return ([
        ['a41c9e2', 'feat: collapse glass surface tokens', 'sana-k · 2h'],
        ['9f02b11', 'fix: segmented control focus ring', 'you · 5h'],
        ['c7d8e30', 'chore: update lockfile', 'dependabot · 1d'],
        ['118aa4f', 'feat: rollover dialog bulk actions', 'you · 2d'],
        ['0b9e6d2', 'test: calendar overflow cells', 'you · 3d'],
      ] as const).map((x) => R('commit', x[1], x[0] + ' · ' + x[2]))
    case 'pulls':
      return [
        R('merge', '#142 Theme tokens refactor', 'Open · review requested', '2h', ok),
        R('merge', '#139 Agent status polling', 'Draft', '2d', t3),
        R('merge', '#137 Calendar drag and drop', 'Merged', '5d', 'oklch(.6 .17 295)'),
      ]
    case 'issues':
      return [
        R('adjust', '#88 Week view overlaps clip titles', 'bug · open', '1d', ok),
        R('adjust', '#85 Reminder snooze across midnight', 'bug · open', '3d', ok),
        R('check_circle', '#80 Add Pournami calendar', 'enhancement · closed', '2w', t3),
      ]
    case 'actions':
      return [
        R(fail ? 'cancel' : 'check_circle', 'CI · main', fail ? 'Failed · test: scheduler › retries' : 'Passed in 3m 12s', '2h', fail ? bad : ok),
        R('check_circle', 'Deploy preview', 'Passed in 1m 48s', '5h', ok),
        R('progress_activity', 'Nightly e2e', 'In progress', 'now', wn),
        R('check_circle', 'CodeQL', 'Passed', '1d', ok),
      ]
    case 'settings':
      return [
        R('call_split', 'Default branch', r.branch),
        R('shield', 'Branch protection', 'Require 1 review on ' + r.branch),
        R('adjust', 'Issues', 'Enabled'),
        R('group', 'Collaborators', '2 people'),
        R('key', 'Deploy keys', '1 key'),
      ]
    default:
      return [
        R('commit', 'Pushed 3 commits to ' + r.branch, 'sana-k', '2h'),
        R('merge', 'Opened #142 Theme tokens refactor', 'you', '2h', ok),
        R(fail ? 'cancel' : 'check_circle', 'CI ' + (fail ? 'failed' : 'passed') + ' on ' + r.branch, 'GitHub Actions', '3h', fail ? bad : ok),
        R('sell', 'Tagged v2.2.0', 'you', '4d'),
      ]
  }
}

/** Status icon, colour and label per CI state. */
export const REPO_STATUS: Record<Repo['status'], [icon: string, color: string, label: string]> = {
  passing: ['check_circle', 'var(--ok)', 'Checks passing'],
  failing: ['cancel', 'var(--bad)', 'Checks failing'],
  running: ['progress_activity', 'var(--warn)', 'Workflow running'],
  none: ['remove', 'var(--text3)', 'No workflows'],
}
