import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import type { ConnState } from '@/services/health'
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

  const rows = computed<ConnRow[]>(() => {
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
    const r = rows.value
    const bad = r.some((x) => x.st === 'failed')
    const sync = r.some((x) => x.st === 'syncing')
    const deg = r.filter((x) => x.st === 'degraded' || x.st === 'auth_required').length
    return {
      bad,
      i: bad ? 'cloud_off' : sync ? 'cloud_sync' : 'cloud_done',
      l: bad ? 'backend unreachable' : sync ? 'synchronizing' : deg ? deg + ' need attention' : 'all connected',
    }
  })

  function retry(k: string) {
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
    busy[k] = true
    setTimeout(() => {
      busy[k] = false
      if (offline.value && k !== 'session') ui.toast('Still unreachable · the core workspace keeps working', 'cloud_off')
    }, 1200)
  }

  return { offline, busy, rows, summary, retry, STATUS }
})
