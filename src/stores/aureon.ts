import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import { useMockAdapters } from '@/api/client'
import { agentsService } from '@/services/agents'
import { githubService, type GithubConnection } from '@/services/github'
import { healthService, type Integrations, type Readiness } from '@/services/health'
import { settingsService } from '@/services/settings'
import { useV4 } from '@/features/v4/store'
import { useIntegrations } from '@/features/integrations/store'
import { useAuth } from './auth'
import { useWorkspace } from './workspace'

type Source = 'agents' | 'keys' | 'github' | 'approvals' | 'health'

const POLL = { agents: 15_000, approvals: 15_000, health: 30_000 } as const

/**
 * Live Aureon data (only with VITE_ADAPTER=aureon). After sign-in it loads
 * agents + scheduler jobs, settings/keys, GitHub connection + repositories, the
 * approval inbox and health, then polls agents, approvals and health while the
 * tab is visible. Each source keeps its own error, so one failing integration
 * never blocks the rest of the workspace. Sign-out stops everything.
 */
export const useAureon = defineStore('aureon', () => {
  const live = !useMockAdapters()
  const auth = useAuth()
  const ws = useWorkspace()

  const loading = reactive<Record<Source, boolean>>({ agents: false, keys: false, github: false, approvals: false, health: false })
  const errors = reactive<Record<Source, string>>({ agents: '', keys: '', github: '', approvals: '', health: '' })
  const loadedAt = reactive<Partial<Record<Source, number>>>({})
  const ready = ref<Readiness | null>(null)
  const integrations = ref<Integrations | null>(null)
  /** null = never answered */
  const reachable = ref<boolean | null>(null)
  const github = ref<GithubConnection | null>(null)

  async function run(src: Source, fn: () => Promise<void>) {
    loading[src] = true
    try {
      await fn()
      errors[src] = ''
      loadedAt[src] = Date.now()
    } catch (e) {
      errors[src] = (e as Error).message || 'Request failed'
    } finally {
      loading[src] = false
    }
  }

  const loadAgents = () =>
    run('agents', async () => {
      const a = await agentsService.list()
      if (a) ws.agents = a
    })
  const loadKeys = () =>
    run('keys', async () => {
      const k = await settingsService.list()
      if (k) ws.keys = k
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
      if (repos) ws.repos = repos
      integ.demo.gh = github.value?.ok === false ? 'error' : 'connected'
    })
  const loadApprovals = () => run('approvals', () => useV4().loadApprovals())
  const loadHealth = () =>
    run('health', async () => {
      const [r, i] = await Promise.all([healthService.ready(), healthService.integrations()])
      ready.value = r
      reachable.value = r != null
      integrations.value = i
      if (!r) throw new Error('Aureon did not answer /api/health/ready')
    })

  const timers: ReturnType<typeof setInterval>[] = []
  const visible = () => globalThis.document?.visibilityState !== 'hidden'
  function every(ms: number, fn: () => Promise<void>) {
    timers.push(setInterval(() => visible() && void fn(), ms))
  }

  let started = false
  async function start() {
    if (!live || started) return
    started = true
    await Promise.all([loadHealth(), loadAgents(), loadKeys(), loadGithub(), loadApprovals()])
    every(POLL.agents, loadAgents)
    every(POLL.approvals, loadApprovals)
    every(POLL.health, loadHealth)
  }
  function stop() {
    timers.splice(0).forEach(clearInterval)
    started = false
  }
  /** Re-read everything now (Connections → Retry). */
  const refresh = () => Promise.all([loadHealth(), loadAgents(), loadKeys(), loadGithub(), loadApprovals()])

  if (live) {
    // Don't show fixture integrations as if they were real: start empty until Aureon answers.
    ws.agents = []
    ws.repos = []
    ws.keys = []
    watch(
      () => auth.signedIn,
      (on) => (on ? void start() : stop()),
      { immediate: true },
    )
  }

  return {
    live, loading, errors, loadedAt, ready, integrations, reachable, github,
    start, stop, refresh, loadAgents, loadKeys, loadGithub, loadApprovals, loadHealth,
  }
})
