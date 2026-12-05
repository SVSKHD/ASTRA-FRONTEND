import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { sectionState, type ConnState } from '@/services/health'
import { useAureon } from './aureon'
import { useWorkspaceSync } from './workspaceSync'
import { useAuth } from './auth'
import { useMail } from './mail'
import { useUi } from './ui'
import { useWorkspace } from './workspace'

export interface ConnRow {
  key: string
  i: string
  l: string
  /** the Aureon endpoint that reports this status */
  ep: string
  st: ConnState
  sub: string
  sl: string
  dot: string
  canRetry: boolean
  retryL: string
  /** not checked yet (lazy): left out of the header summary */
  unknown?: boolean
}

const STATUS: Record<ConnState, [string, string]> = {
  connected: ['Connected', 'var(--ok)'],
  syncing: ['Synchronizing', 'var(--accent)'],
  disconnected: ['Disconnected', 'var(--text3)'],
  auth_required: ['Sign-in needed', 'var(--warn)'],
  degraded: ['Degraded', 'var(--warn)'],
  failed: ['Failed', 'var(--bad)'],
}

/**
 * One status per integration. Each integration owns its own loading/error, so a
 * failing one never blocks the shell. Status checks fan in right after sign-in
 * (staggered like the prototype so the user sees them resolve).
 */
export const useConnection = defineStore('connection', () => {
  const ui = useUi()
  const auth = useAuth()
  const ws = useWorkspace()
  const mailStore = useMail()
  /** Preview the "backend unreachable" state. */
  const offline = ref(false)
  const busy = reactive<Record<string, boolean>>({})

  const row = (key: string, i: string, l: string, ep: string, st: ConnState, sub: string, unknown = false): ConnRow => ({
    unknown,
    key, i, l, ep, st, sub: st === 'syncing' ? 'Checking…' : sub, sl: STATUS[st][0], dot: STATUS[st][1],
    canRetry: st !== 'syncing' && st !== 'connected', retryL: key === 'gmail' && !mailStore.mail.accts.length ? (mailStore.supported ? 'Connect' : 'Details') : key === 'gcal' ? 'Details' : 'Retry',
  })
  const LABELS: Record<string, [string, string]> = {
    dhan: ['candlestick_chart', 'Dhan broker'], mt5: ['monitoring', 'MetaTrader 5'], discord: ['notifications', 'Discord'],
    webhooks: ['webhook', 'Webhook worker'], webhook_worker: ['webhook', 'Webhook worker'], backups: ['backup', 'Backups'], db_role: ['database', 'Database role'],
  }

  /** Aureon mode: every row is read from the backend. */
  const liveRows = computed<ConnRow[]>(() => {
    const au = useAureon()
    const ma = mailStore.mail.accts
    const busyOr = (k: string, st: ConnState): ConnState => (busy[k] ? 'syncing' : st)
    const checks = Object.entries(au.ready?.checks || {})
    const badChecks = checks.filter(([, c]) => c.ok === false).map(([n]) => n)
    const aureonSt: ConnState = au.reachable === null ? 'syncing' : !au.reachable ? 'failed' : badChecks.length ? 'degraded' : 'connected'
    const aureonSub = !au.reachable
      ? 'Unreachable · your workspace keeps working'
      : badChecks.length ? badChecks.join(', ') + ' not ready' : checks.map(([n, c]) => n + (c.latency_ms != null ? ` ${Math.round(c.latency_ms)}ms` : '')).join(' · ') || 'Ready'
    const off = au.reachable === false
    const agBad = ws.agents.filter((a) => a.status === 'failed' || a.status === 'disconnected').length
    const agUnknown = !off && !au.errors.agents && !au.loadedAt.agents && !au.loading.agents
    const agSt: ConnState = off ? 'failed' : au.errors.agents ? 'failed' : !au.loadedAt.agents ? 'syncing' : agBad ? 'degraded' : 'connected'
    const sections = au.integrations?.integrations || {}
    const claude = sectionState(sections.claude)
    const gh = au.github
    const ghUnknown = !off && !au.errors.github && !au.loadedAt.github && !au.loading.github
    const ghSt: ConnState = off ? 'failed' : au.errors.github ? 'failed' : !au.loadedAt.github ? 'syncing' : gh && !gh.configured ? 'disconnected' : gh?.ok === false ? 'failed' : 'connected'
    const out: ConnRow[] = [
      row('session', 'verified_user', 'Your session', 'GET /api/auth/me', 'connected', auth.user.email + ' · ' + auth.user.role),
      row('workspace', 'cloud_sync', 'Workspace data', '/api/finance/documents · /changes', busyOr('workspace', useWorkspaceSync().status.st), useWorkspaceSync().status.sub),
      row('aureon', 'dns', 'Aureon backend', 'GET /api/health/ready', busyOr('aureon', aureonSt), aureonSub),
      row('agents', 'smart_toy', 'Agent assembler', 'GET /api/agents', busyOr('agents', agSt),
        agUnknown ? 'Checked when you open Agents or Connections' : au.errors.agents || `${ws.agents.length} agents · ${agBad ? agBad + ' need attention' : 'all healthy'}`, agUnknown),
      row('ai', 'neurology', 'Claude gateway', 'GET /api/v1/system/integrations', busyOr('ai', off ? 'failed' : !au.integrations ? (au.loadedAt.health ? 'auth_required' : 'syncing') : claude || 'degraded'),
        !au.integrations ? 'Admin only' : sections.claude?.error || String(sections.claude?.model_main || sections.claude?.status || 'Not reported')),
      row('voice', 'graphic_eq', 'Voice agent', 'POST /api/v1/voice/intent', off ? 'failed' : 'degraded', 'Navigation intents only · no speech stream yet'),
      row('github', 'commit', 'GitHub', 'GET /api/v1/github/connection', busyOr('github', ghSt),
        ghUnknown ? 'Checked when you open GitHub or Connections' : au.errors.github || (gh && !gh.configured ? 'Not configured on the server' : `${gh?.login || 'GitHub'} · ${ws.repos.length} repositories`), ghUnknown),
    ]
    for (const [k, sec] of Object.entries(sections)) {
      if (k === 'claude' || k === 'github') continue
      const st = sectionState(sec)
      if (!st) continue
      const [i, l] = LABELS[k] || ['extension', k.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())]
      out.push(row(k, i, l, 'GET /api/v1/system/integrations', off ? 'failed' : st, sec.error || String(sec.status || '')))
    }
    out.push(
      row('gmail', 'mail', 'Gmail', 'No Aureon endpoint yet', 'disconnected', 'Not available · Aureon has no Gmail API yet'),
      row('gcal', 'calendar_month', 'Google Calendar', 'Not wired · Google sign-in is off in Astra', 'auth_required', 'Needs Google sign-in in Aureon'),
    )
    return out
  })

  const rows = computed<ConnRow[]>(() => {
    if (useAureon().live) return liveRows.value

    void ui.now
    const boot = Date.now() - auth.bootAt
    const off = offline.value
    const agErr = ws.agents.some((a) => a.status === 'failed')
    const ma = mailStore.mail.accts
    const R: [string, string, string, string, ConnState, string, number][] = [
      ['session', 'verified_user', 'Your session', 'GET /api/auth/me', 'connected', 'Cookie session · expires in 11h', 300],
      ['aureon', 'dns', 'Aureon backend', 'GET /api/health/ready', off ? 'failed' : 'connected', off ? 'Unreachable · your workspace keeps working' : 'Postgres, Redis and storage ready', 500],
      ['agents', 'smart_toy', 'Agent assembler', 'GET /api/agents', off ? 'failed' : agErr ? 'degraded' : 'connected', off ? 'Waiting for the backend' : ws.agents.length + ' agents · ' + (agErr ? '1 failed run' : 'all healthy'), 900],
      ['ai', 'neurology', 'AI providers', 'GET /api/v1/settings/diagnostics', off ? 'failed' : 'connected', off ? 'Waiting for the backend' : 'Claude gateway · OpenRouter', 1300],
      ['voice', 'graphic_eq', 'Voice agent', 'POST /api/v1/voice/intent', off ? 'failed' : 'degraded', off ? 'Waiting for the backend' : 'Navigation intents only · no speech stream yet', 1700],
      ['github', 'commit', 'GitHub', 'GET /api/v1/github/connection', off ? 'failed' : 'connected', off ? 'Waiting for the backend' : 'GitHub App · 6 repositories', 2100],
      ['gmail', 'mail', 'Gmail', 'Proposed agent · no Aureon API yet', !ma.length ? 'disconnected' : mailStore.mail.paused ? 'degraded' : 'connected', !ma.length ? 'No account connected' : mailStore.mail.paused ? 'Sync paused' : ma.length + ' account' + (ma.length > 1 ? 's' : '') + ' · fictional mail', 2500],
      ['gcal', 'calendar_month', 'Google Calendar', 'Not wired · Google sign-in is off in Astra', 'auth_required', 'Needs Google sign-in in Aureon', 2900],
    ]
    return R.map(([key, i, l, ep, st0, sub, ms]) => {
      const st: ConnState = busy[key] || boot < ms ? 'syncing' : st0
      return {
        key, i, l, ep, st, sub: st === 'syncing' ? 'Checking…' : sub, sl: STATUS[st][0], dot: STATUS[st][1],
        canRetry: st !== 'syncing' && st !== 'connected', retryL: key === 'gmail' && !ma.length ? 'Connect' : key === 'gcal' ? 'Details' : 'Retry',
      }
    })
  })

  const summary = computed(() => {
    const r = rows.value.filter((x) => !x.unknown)
    // "unreachable" only when Aureon itself (or, in mock mode, the scripted backend) is down
    const down = r.some((x) => x.key === 'aureon' && x.st === 'failed')
    const sync = r.some((x) => x.st === 'syncing')
    const attention = r.filter((x) => x.st === 'failed' || x.st === 'degraded' || x.st === 'auth_required').length
    return {
      /** show the alert badge */
      bad: down || r.some((x) => x.st === 'failed'),
      i: down ? 'cloud_off' : sync ? 'cloud_sync' : 'cloud_done',
      l: down ? 'backend unreachable' : sync ? 'synchronizing' : attention ? attention + ' need attention' : 'all connected',
    }
  })

  function retry(k: string) {
    if (k === 'gmail' && !mailStore.supported) {
      ui.toast('Gmail needs a Gmail agent in Aureon, which doesn’t exist yet', 'mail')
      return
    }
    if (k === 'gmail' && !mailStore.mail.accts.length) {
      ui.close('sync')
      mailStore.mail.tab = 'acct'
      mailStore.mail.adding = true
      ui.open('mail')
      return
    }
    if (k === 'gcal') {
      ui.toast('Google Calendar needs Google sign-in, which Aureon doesn’t offer yet', 'calendar_month')
      return
    }
    const au = useAureon()
    if (au.live) {
      busy[k] = true
      const load = k === 'workspace' ? () => useWorkspaceSync().retry().then(() => {}) : k === 'agents' ? au.loadAgents : k === 'github' ? au.loadGithub : au.loadHealth
      void load().finally(() => {
        busy[k] = false
        if (au.reachable === false && k !== 'session') ui.toast('Still unreachable · the core workspace keeps working', 'cloud_off')
      })
      return
    }
    busy[k] = true
    setTimeout(() => {
      busy[k] = false
      if (offline.value && k !== 'session') ui.toast('Still unreachable · the core workspace keeps working', 'cloud_off')
    }, 1200)
  }

  return { offline, busy, rows, summary, retry, STATUS }
})
