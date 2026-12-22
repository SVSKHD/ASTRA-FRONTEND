import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import { API_BASE, useMockAdapters } from '@/api/client'
import { agentsService } from '@/services/agents'
import { githubService, type GithubConnection } from '@/services/github'
import { healthService, type Integrations, type Readiness } from '@/services/health'
import { settingsService } from '@/services/settings'
import { useV4 } from '@/features/v4/store'
import { useIntegrations } from '@/features/integrations/store'
import { useAuth } from './auth'
import { useUi, type DialogName } from './ui'
import { useWorkspace } from './workspace'

export type Source = 'agents' | 'keys' | 'github' | 'approvals' | 'health'

/** Which dialogs need which live data. Nothing else is fetched at startup. */
const NEEDS: Partial<Record<DialogName, Source[]>> = {
  agents: ['agents'],
  agF: ['agents'],
  // waiting Claude approvals draw agent → approval engine lines
  orch: ['agents', 'approvals'],
  keys: ['keys'],
  kEdit: ['keys'],
  gh: ['github'],
  inbox: ['approvals'],
  sync: ['health', 'agents', 'github'],
  settings: ['github'],
  // project links: pick from Aureon's GitHub repositories
  project: ['github'],
}
/** Polling while the dialog that needs the source is open (approvals use the SSE stream instead). */
const LIVE_POLL: Partial<Record<Source, number>> = { agents: 15_000 }
/** Health is the only background poll (header connection icon): slower when all is well. */
const HEALTH_OK_MS = 60_000
const HEALTH_BAD_MS = 20_000
/** A source loaded within this window is not re-read just because a dialog reopened. */
const FRESH_MS = 10_000

/**
 * Live Aureon integration data (production builds / VITE_ADAPTER=aureon).
 *
 * - Lazy: after sign-in only health is read. Agents, keys, GitHub and approvals are
 *   read when a dialog that shows them opens, and polled only while it stays open.
 * - One request per source at a time (no overlapping polls); identical in-flight
 *   GETs are shared by the API client.
 * - Hidden tab: no polling. Focus / reconnect: refresh what is open.
 * - Sign-out: everything stops (the client aborts in-flight requests).
 * Each source keeps its own error, so one failing integration never blocks the rest.
 */
export const useAureon = defineStore('aureon', () => {
  const live = !useMockAdapters()
  const auth = useAuth()
  const ws = useWorkspace()
  const ui = useUi()

  const loading = reactive<Record<Source, boolean>>({ agents: false, keys: false, github: false, approvals: false, health: false })
  const errors = reactive<Record<Source, string>>({ agents: '', keys: '', github: '', approvals: '', health: '' })
  const loadedAt = reactive<Partial<Record<Source, number>>>({})
  const ready = ref<Readiness | null>(null)
  const integrations = ref<Integrations | null>(null)
  /** null = never answered */
  const reachable = ref<boolean | null>(null)
  const github = ref<GithubConnection | null>(null)
  let active = false

  const running: Partial<Record<Source, Promise<void>>> = {}
  /** Run a source's load once at a time; a second caller waits for the same run. */
  function run(src: Source, fn: () => Promise<void>): Promise<void> {
    if (!active) return Promise.resolve()
    const cur = running[src]
    if (cur) return cur
    loading[src] = true
    const p = (async () => {
      try {
        await fn()
        errors[src] = ''
        loadedAt[src] = Date.now()
      } catch (e) {
        if ((e as Error).name !== 'AbortError') errors[src] = (e as Error).message || 'Request failed'
      } finally {
        loading[src] = false
        delete running[src]
      }
    })()
    running[src] = p
    return p
  }

  const loadAgents = () =>
    run('agents', async () => {
      const a = await agentsService.list()
      if (a && active) ws.agents = a
    })
  const loadKeys = () =>
    run('keys', async () => {
      const k = await settingsService.list()
      if (k && active) ws.keys = k
    })
  const loadGithub = () =>
    run('github', async () => {
      const integ = useIntegrations()
      try {
        github.value = await githubService.connection()
      } catch (e) {
        integ.demo.gh = 'error'
        throw e
      }
      if (github.value && !github.value.configured) {
        integ.demo.gh = 'disconnected'
        ws.repos = []
        return
      }
      const repos = await githubService.repositories()
      if (repos && active) ws.repos = repos
      integ.demo.gh = github.value?.ok === false ? 'error' : 'connected'
    })
  const loadApprovals = () => run('approvals', () => useV4().loadApprovals())
  const loadHealth = () =>
    run('health', async () => {
      const [r, i] = await Promise.all([healthService.ready(), healthService.integrations()])
      if (!active) return
      ready.value = r
      reachable.value = r != null
      integrations.value = i
      if (!r) throw new Error('Aureon did not answer /api/health/ready')
    })
  const LOAD: Record<Source, () => Promise<void>> = { agents: loadAgents, keys: loadKeys, github: loadGithub, approvals: loadApprovals, health: loadHealth }

  /** Load a source unless it was read moments ago. */
  const ensure = (s: Source, force = false) => (force || !loadedAt[s] || Date.now() - loadedAt[s]! > FRESH_MS ? LOAD[s]() : Promise.resolve())

  // ── timers ──
  const visible = () => globalThis.document?.visibilityState !== 'hidden'
  let healthTimer: ReturnType<typeof setTimeout> | undefined
  function scheduleHealth() {
    clearTimeout(healthTimer)
    if (!active) return
    healthTimer = setTimeout(async () => {
      if (visible()) await loadHealth()
      scheduleHealth()
    }, reachable.value === false || errors.health ? HEALTH_BAD_MS : HEALTH_OK_MS)
  }
  const pollTimers: Partial<Record<Source, ReturnType<typeof setTimeout>>> = {}
  /** Sources the open dialogs need right now. */
  const needed = () => new Set(ui.stack.flatMap((d) => NEEDS[d] || []))
  function schedulePoll(s: Source) {
    clearTimeout(pollTimers[s])
    const ms = LIVE_POLL[s]
    if (!active || !ms) return
    pollTimers[s] = setTimeout(async () => {
      if (!needed().has(s)) return
      if (visible()) await LOAD[s]()
      schedulePoll(s)
    }, ms)
  }

  // ── approvals: server-sent events while the inbox is open ──
  /** 'live' = stream connected, 'polling' = fallback, 'off' = inbox closed */
  const approvalsFeed = ref<'off' | 'live' | 'polling'>('off')
  let es: EventSource | null = null
  let feedTimer: ReturnType<typeof setTimeout> | undefined
  let reloadTimer: ReturnType<typeof setTimeout> | undefined
  const FALLBACK_MS = 30_000
  function openApprovalsFeed() {
    if (es || !active) return
    if (typeof EventSource === 'undefined') return fallbackPoll()
    // same-origin: the session cookie goes with it; the browser reconnects with Last-Event-ID
    es = new EventSource(API_BASE + '/api/v1/approvals/stream', { withCredentials: true })
    es.addEventListener('open', () => {
      approvalsFeed.value = 'live'
      clearTimeout(feedTimer)
    })
    es.addEventListener('approval', () => {
      // coalesce bursts into one inbox read
      clearTimeout(reloadTimer)
      reloadTimer = setTimeout(() => void loadApprovals(), 300)
    })
    es.addEventListener('error', () => {
      if (es?.readyState === EventSource.CLOSED) {
        es = null
        fallbackPoll()
      }
    })
  }
  function fallbackPoll() {
    approvalsFeed.value = 'polling'
    clearTimeout(feedTimer)
    feedTimer = setTimeout(async () => {
      if (!active || !needed().has('approvals')) return
      if (visible()) await loadApprovals()
      fallbackPoll()
    }, FALLBACK_MS)
  }
  function closeApprovalsFeed() {
    es?.close()
    es = null
    clearTimeout(feedTimer)
    clearTimeout(reloadTimer)
    approvalsFeed.value = 'off'
  }

  function start() {
    if (!live || active) return
    active = true
    void loadHealth().then(scheduleHealth)
    // anything already open (e.g. after a reload with a dialog restored)
    needed().forEach((s) => void ensure(s).then(() => schedulePoll(s)))
    if (needed().has('approvals')) openApprovalsFeed()
  }
  function stop() {
    active = false
    closeApprovalsFeed()
    clearTimeout(healthTimer)
    Object.values(pollTimers).forEach((t) => clearTimeout(t))
  }
  /** Re-read everything now (Connections → Retry). */
  const refresh = () => Promise.all((['health', 'agents', 'github', 'keys', 'approvals'] as Source[]).map((s) => LOAD[s]()))

  if (live) {
    watch(
      () => auth.signedIn,
      (on) => (on ? start() : stop()),
      { immediate: true },
    )
    // lazy: load (and poll) a source when a dialog that shows it opens
    watch(
      () => [...needed()].sort().join(','),
      (now, before) => {
        if (!active) return
        const prev = new Set((before || '').split(',').filter(Boolean))
        now.split(',').filter(Boolean).forEach((s) => {
          if (!prev.has(s)) void ensure(s as Source).then(() => schedulePoll(s as Source))
        })
        if (now.includes('approvals')) openApprovalsFeed()
        else closeApprovalsFeed()
      },
    )
    // back to the tab, or back online: refresh what's on screen
    const resync = () => {
      if (!active || !visible()) return
      void ensure('health')
      needed().forEach((s) => void ensure(s))
    }
    globalThis.document?.addEventListener('visibilitychange', resync)
    globalThis.addEventListener?.('focus', resync)
    globalThis.addEventListener?.('online', resync)
  }

  return {
    live, loading, errors, loadedAt, ready, integrations, reachable, github, approvalsFeed,
    start, stop, refresh, ensure, loadAgents, loadKeys, loadGithub, loadApprovals, loadHealth,
  }
})
