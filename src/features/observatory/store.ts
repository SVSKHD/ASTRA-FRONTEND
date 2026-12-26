/**
 * Agent Observatory state (Phase 5): what needs attention, the run list, one open run with its
 * operations (Python vs AI per step), AI usage, plugin reuse, recommendations, failures and
 * runtime resources. Every value is an Aureon response; mock mode reports "not connected".
 *
 * The open run's live trace, pause / resume / cancel / retry and their confirmations are the
 * runtime workspace's own (features/runtime/store.ts): this store opens the same run there and
 * re-reads the operations when new trace events arrive. Nothing about controls is duplicated.
 */
import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'
import { useRuntime } from '@/features/runtime/store'
import {
  observatoryService as svc,
  type AiCallPage,
  type AiPolicy,
  type AiRecommendation,
  type Analytics,
  type Attention,
  type FailureGroup,
  type RunOperations,
  type RunPage,
  type StorageStatus,
} from '@/services/observatory'
import { idle, isEmptyAnalytics, isEmptyList, load, loading, toErrorState, type ErrorState, type LoadState } from './contracts'

export type ObsSection = 'live' | 'usage' | 'reuse' | 'recommendations' | 'failures' | 'resources'
export type ObsPeriod = '24h' | '7d' | '30d' | 'all'
export const RUNS_PAGE = 20
export const AI_CALLS_PAGE = 20
/** how long after the last new trace event the operations are read again */
export const OPS_REFRESH_MS = 1_200

const PERIOD_MS: Record<Exclude<ObsPeriod, 'all'>, number> = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 }
/** The scope of a period as Aureon's `since` (relative to now; nothing is a fixed date). */
export function periodQuery(p: ObsPeriod, now = Date.now()): { since?: string } {
  return p === 'all' ? {} : { since: new Date(now - PERIOD_MS[p]).toISOString() }
}

export const useObservatory = defineStore('observatory', () => {
  const rt = useRuntime()
  const section = ref<ObsSection>('live')
  const period = ref<ObsPeriod>('30d')
  /** admins: every user's runs (Aureon honours `all` for admins only) */
  const allRuns = ref(false)

  // --- attention and runs ----------------------------------------------------------------------
  const attention = ref<LoadState<Attention[]>>(idle())
  const runs = ref<LoadState<RunPage>>(idle())
  const offset = ref(0)
  let runsGen = 0

  async function loadAttention() {
    attention.value = loading()
    attention.value = await load(() => svc.attention(), isEmptyList)
  }
  async function loadRuns() {
    const g = ++runsGen
    runs.value = loading()
    const next = await load(() => svc.runs({ limit: RUNS_PAGE, offset: offset.value, ...(allRuns.value ? { all: true } : {}) }), isEmptyList)
    if (g === runsGen) runs.value = next
  }
  function page(dir: 1 | -1) {
    const r = runs.value
    const total = r.status === 'ready' ? r.data.total : 0
    const next = offset.value + dir * RUNS_PAGE
    if (next < 0 || (dir > 0 && next >= total)) return
    offset.value = next
    return loadRuns()
  }
  function setAllRuns(v: boolean) {
    allRuns.value = v
    offset.value = 0
    return loadRuns()
  }

  // --- one run ---------------------------------------------------------------------------------
  const selectedId = ref<string | null>(null)
  const operations = ref<LoadState<RunOperations>>(idle())
  /** a failed background re-read keeps the last good operations on screen and says why here */
  const opsRefreshError = ref<ErrorState | null>(null)
  let opsGen = 0
  let opsTimer: ReturnType<typeof setTimeout> | undefined

  async function loadOperations(id: string, quiet = false) {
    const g = ++opsGen
    if (!quiet) operations.value = loading()
    const next = await load(() => svc.operations(id), (d) => d.operations.length === 0)
    if (g !== opsGen || selectedId.value !== id || next.status === 'idle') return
    if (quiet && next.status === 'error' && operations.value.status === 'ready') opsRefreshError.value = next
    else {
      operations.value = next
      opsRefreshError.value = null
    }
  }

  /** Open a run: its operations here, and the same run in the runtime store for trace and controls. */
  function selectRun(id: string) {
    section.value = 'live'
    if (selectedId.value === id && rt.runId === id) return
    selectedId.value = id
    opsRefreshError.value = null
    void loadOperations(id)
    void rt.openRun(id)
  }
  function closeRun() {
    clearTimeout(opsTimer)
    opsGen++
    selectedId.value = null
    operations.value = idle()
    opsRefreshError.value = null
    if (rt.runId) rt.closeRun()
  }

  // new trace events (or a control's answer) → read the operations again, once things settle
  watch(
    () => [rt.events.length, rt.run?.status, rt.run?.paused] as const,
    () => {
      const id = selectedId.value
      if (!id || rt.runId !== id || operations.value.status === 'loading') return
      clearTimeout(opsTimer)
      opsTimer = setTimeout(() => void loadOperations(id, true), OPS_REFRESH_MS)
    },
  )

  // --- period-scoped reads -----------------------------------------------------------------------
  const analytics = ref<LoadState<Analytics>>(idle())
  const aiCalls = ref<LoadState<AiCallPage>>(idle())
  const failures = ref<LoadState<FailureGroup[]>>(idle())
  const recommendations = ref<LoadState<AiRecommendation[]>>(idle())
  /** the HDD artifact store now (not period-scoped) */
  const storage = ref<LoadState<StorageStatus>>(idle())

  async function loadAnalytics() {
    analytics.value = loading()
    analytics.value = await load(() => svc.analytics(periodQuery(period.value)), isEmptyAnalytics)
  }
  async function loadAiCalls() {
    aiCalls.value = loading()
    aiCalls.value = await load(() => svc.aiCalls({ ...periodQuery(period.value), limit: AI_CALLS_PAGE, offset: 0 }), isEmptyList)
  }
  async function loadFailures() {
    failures.value = loading()
    failures.value = await load(() => svc.failures(periodQuery(period.value)), isEmptyList)
  }
  async function loadStorage() {
    storage.value = loading()
    storage.value = await load(() => svc.storage())
  }
  async function loadRecommendations() {
    recommendations.value = loading()
    recommendations.value = await load(() => svc.recommendations(periodQuery(period.value)), isEmptyList)
  }

  /** What each section reads. `force` reads again even when it has an answer. */
  function loadSection(s: ObsSection, force = false) {
    const need = (x: LoadState<unknown>) => force || x.status === 'idle' || x.status === 'error'
    const jobs: Promise<unknown>[] = []
    if (s === 'live') {
      if (need(attention.value)) jobs.push(loadAttention())
      if (need(runs.value)) jobs.push(loadRuns())
      if (force && selectedId.value) jobs.push(loadOperations(selectedId.value))
    } else if (s === 'usage') {
      if (need(analytics.value)) jobs.push(loadAnalytics())
      if (need(aiCalls.value)) jobs.push(loadAiCalls())
    } else if (s === 'reuse' || s === 'resources') {
      if (need(analytics.value)) jobs.push(loadAnalytics())
      if (s === 'resources' && need(storage.value)) jobs.push(loadStorage())
    } else if (s === 'recommendations') {
      if (need(recommendations.value)) jobs.push(loadRecommendations())
    } else if (s === 'failures') {
      if (need(failures.value)) jobs.push(loadFailures())
    }
    return Promise.all(jobs)
  }
  function setPeriod(p: ObsPeriod) {
    if (p === period.value) return
    period.value = p
    analytics.value = idle()
    aiCalls.value = idle()
    failures.value = idle()
    recommendations.value = idle()
    return loadSection(section.value)
  }

  // --- AI policy per workflow ----------------------------------------------------------------------
  const policies = reactive<Record<string, LoadState<AiPolicy>>>({})
  const policyBusy = ref(false)
  const policyError = ref<ErrorState | null>(null)

  async function loadPolicy(workflowId: string) {
    policies[workflowId] = loading()
    policies[workflowId] = await load(() => svc.aiPolicy(workflowId))
  }

  /** PUT the switch (admin). On success Aureon's answer becomes the policy shown. */
  async function setPolicy(workflowId: string, enable: boolean, reason?: string): Promise<boolean> {
    policyBusy.value = true
    policyError.value = null
    try {
      const out = await svc.setAiPolicy(workflowId, { ai_enabled: enable, ...(reason?.trim() ? { reason: reason.trim() } : {}) })
      if (out === null) {
        policyError.value = { status: 'error', code: 'not_connected', message: 'Not connected to Aureon', retryable: false, httpStatus: 0 }
        return false
      }
      policies[workflowId] = { status: 'ready', data: out }
      return true
    } catch (e) {
      const err = toErrorState(e)
      policyError.value = err.status === 'error' ? err : null
      return false
    } finally {
      policyBusy.value = false
    }
  }

  function refresh() {
    return loadSection(section.value, true)
  }

  return {
    section, period, allRuns, attention, runs, offset, loadAttention, loadRuns, page, setAllRuns,
    selectedId, operations, opsRefreshError, loadOperations, selectRun, closeRun,
    analytics, aiCalls, failures, recommendations, loadAnalytics, loadAiCalls, loadFailures, loadRecommendations, loadSection, setPeriod,
    storage, loadStorage,
    policies, policyBusy, policyError, loadPolicy, setPolicy, refresh,
  }
})
