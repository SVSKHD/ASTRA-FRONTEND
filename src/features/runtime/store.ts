/**
 * Runtime workspace state: workflows, run history, one open run with its steps and live trace.
 *
 * Live status polls GET /runs/{id}/events?after_id= and merges only new events (by id). New
 * events refresh the run detail; quiet polls back off; errors back off harder; a hidden tab
 * pauses polling; a terminal run stops it (after one last drain of the trace). Nothing here
 * invents data: every value is an Aureon response, and mock mode reports "not connected".
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { idle, load, loading, toErrorState, type ErrorState, type LoadState, isEmptyList } from '@/features/observatory/contracts'
import { runtimeService, type ControlAction, type PreparedControl } from '@/services/runtime'
import type { ReconcileDecision, RuntimeEventsPage, RuntimeGraph, RuntimeRunDetail, RuntimeRunsPage, RuntimeRunStatus, RuntimeTraceEvent } from '@/services/runtime.types'
import { workflowsService, type WorkflowPage } from '@/services/workflows'
import { isTerminalRun } from './format'

export const POLL_BASE_MS = 2_000
export const POLL_MAX_MS = 15_000
export const POLL_ERROR_MAX_MS = 60_000
export const EVENTS_LIMIT = 500
export const RUNS_PAGE = 20
/** the trace kept in memory for one open run */
export const EVENTS_KEEP = 2_000

const isAbort = (e: unknown) => !!e && typeof e === 'object' && (e as { name?: string }).name === 'AbortError'
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/** Merge new events into a sorted, de-duplicated list. Returns the list and how many were new. */
export function mergeEvents(have: RuntimeTraceEvent[], incoming: RuntimeTraceEvent[], keep = EVENTS_KEEP): { list: RuntimeTraceEvent[]; added: number } {
  if (!incoming.length) return { list: have, added: 0 }
  const ids = new Set(have.map((e) => e.id))
  const fresh = incoming.filter((e) => !ids.has(e.id) && (ids.add(e.id), true))
  if (!fresh.length) return { list: have, added: 0 }
  const list = [...have, ...fresh].sort((a, b) => a.id - b.id)
  return { list: list.length > keep ? list.slice(list.length - keep) : list, added: fresh.length }
}

export interface ActionState {
  label: string
  /** what the person asked for (action, run, inputs); the same request again reuses the key */
  sig: string
  prepared: PreparedControl
  error: ErrorState | null
}

export const useRuntime = defineStore('runtime', () => {
  // --- workflows and run history ---------------------------------------------------------------
  const workflows = ref<LoadState<WorkflowPage>>(idle())
  const workflowId = ref<string | null>(null)
  const status = ref<RuntimeRunStatus | null>(null)
  const offset = ref(0)
  const runs = ref<LoadState<RuntimeRunsPage>>(idle())
  let runsCtl: AbortController | null = null

  async function loadWorkflows() {
    workflows.value = loading()
    workflows.value = await load(() => workflowsService.list({ limit: 100, offset: 0 }), isEmptyList)
  }

  async function loadRuns() {
    runsCtl?.abort()
    const ctl = (runsCtl = new AbortController())
    runs.value = loading()
    const q = {
      limit: RUNS_PAGE,
      offset: offset.value,
      ...(workflowId.value ? { workflow_id: workflowId.value } : {}),
      ...(status.value ? { status: status.value } : {}),
    }
    const next = await load(() => runtimeService.runs(q, ctl.signal), isEmptyList)
    if (ctl === runsCtl && next.status !== 'idle') runs.value = next
  }
  function setWorkflow(id: string | null) {
    workflowId.value = id
    offset.value = 0
    return loadRuns()
  }
  function setStatus(s: RuntimeRunStatus | null) {
    status.value = s
    offset.value = 0
    return loadRuns()
  }
  function page(dir: 1 | -1) {
    const r = runs.value
    const total = r.status === 'ready' ? r.data.total : 0
    const next = offset.value + dir * RUNS_PAGE
    if (next < 0 || (dir > 0 && next >= total)) return
    offset.value = next
    return loadRuns()
  }

  // --- one run ---------------------------------------------------------------------------------
  const runId = ref<string | null>(null)
  const detail = ref<LoadState<RuntimeRunDetail>>(idle())
  const graph = shallowRef<RuntimeGraph | null>(null)
  const events = shallowRef<RuntimeTraceEvent[]>([])
  const lastId = ref<number | null>(null)
  const selectedStep = ref<string | null>(null)
  const poll = reactive({ active: false, hidden: false, delay: POLL_BASE_MS, errors: 0, error: null as ErrorState | null, polls: 0 })

  const run = computed(() => (detail.value.status === 'ready' ? detail.value.data : null))
  const terminal = computed(() => !!run.value && isTerminalRun(run.value))

  let gen = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let ctl = new AbortController()

  function take(page: RuntimeEventsPage) {
    const m = mergeEvents(events.value, page.items)
    events.value = m.list
    const maxSeen = m.list.length ? m.list[m.list.length - 1].id : null
    const cursor = [lastId.value, page.last_id, maxSeen].filter((x): x is number => typeof x === 'number')
    lastId.value = cursor.length ? Math.max(...cursor) : null
    return m.added
  }

  async function fetchEvents(id: string, g: number) {
    const page = await runtimeService.events(id, { ...(lastId.value != null ? { after_id: lastId.value } : {}), limit: EVENTS_LIMIT }, ctl.signal)
    if (g !== gen) return null
    if (page === null) return null
    return { added: take(page), full: page.items.length >= EVENTS_LIMIT }
  }

  /** Read every event there is (used for a run that already ended, and as the final drain). */
  async function drain(id: string, g: number) {
    for (let i = 0; i < 20; i++) {
      const r = await fetchEvents(id, g)
      if (!r || !r.full) return
    }
  }

  async function refreshDetail(id: string, g: number) {
    const next = await load(() => runtimeService.run(id, ctl.signal))
    if (g !== gen || next.status === 'idle') return
    // a failed refresh keeps the last good detail on screen; the poll error says why
    if (next.status === 'ready' || detail.value.status !== 'ready') detail.value = next
    else if (next.status === 'error') poll.error = next
  }

  function clearTimer() {
    clearTimeout(timer)
    timer = undefined
  }
  function schedule(ms: number) {
    clearTimer()
    if (!poll.active) return
    if (hidden()) {
      poll.hidden = true
      return
    }
    poll.hidden = false
    timer = setTimeout(() => void tick(), ms)
  }

  async function tick() {
    const id = runId.value
    const g = gen
    if (!id || !poll.active) return
    poll.polls++
    try {
      const r = await fetchEvents(id, g)
      if (g !== gen) return
      if (!r) return stopPolling()
      poll.errors = 0
      poll.error = null
      if (r.added > 0) {
        await refreshDetail(id, g)
        if (g !== gen) return
        poll.delay = POLL_BASE_MS
      } else poll.delay = Math.min(POLL_MAX_MS, Math.round(poll.delay * 1.5))
      if (terminal.value) {
        await drain(id, g)
        return stopPolling()
      }
      schedule(r.full ? 0 : poll.delay)
    } catch (e) {
      if (g !== gen || isAbort(e)) return
      const err = toErrorState(e)
      if (err.status !== 'error') return
      poll.error = err
      poll.errors++
      if (!err.retryable) return stopPolling()
      poll.delay = Math.min(POLL_ERROR_MAX_MS, POLL_BASE_MS * 2 ** poll.errors)
      schedule(poll.delay)
    }
  }

  function onVisibility() {
    if (!poll.active) return
    if (hidden()) {
      clearTimer()
      poll.hidden = true
    } else {
      poll.delay = POLL_BASE_MS
      schedule(0)
    }
  }
  let listening = false
  function listen(on: boolean) {
    if (typeof document === 'undefined' || on === listening) return
    listening = on
    if (on) document.addEventListener('visibilitychange', onVisibility)
    else document.removeEventListener('visibilitychange', onVisibility)
  }

  function startPolling() {
    if (!runId.value) return
    clearTimer()
    poll.active = true
    poll.delay = POLL_BASE_MS
    poll.errors = 0
    listen(true)
    schedule(POLL_BASE_MS)
  }
  function stopPolling() {
    clearTimer()
    poll.active = false
    poll.hidden = false
    listen(false)
  }

  async function loadGraph(d: RuntimeRunDetail, g: number) {
    if (d.engine !== 'graph' || !d.workflow_id || d.workflow_version == null) return
    try {
      const out = await runtimeService.graph(d.workflow_id, d.workflow_version, ctl.signal)
      if (g === gen) graph.value = out
    } catch {
      /* the layout falls back to the run's own edges */
    }
  }

  /** Open one run: detail, then its trace; polls only while the run has not ended. */
  async function openRun(id: string) {
    closeRun()
    const g = gen
    runId.value = id
    detail.value = loading()
    await refreshDetail(id, g)
    if (g !== gen) return
    const d = run.value
    if (!d) return
    void loadGraph(d, g)
    try {
      await drain(id, g)
    } catch (e) {
      if (g !== gen || isAbort(e)) return
      const err = toErrorState(e)
      if (err.status === 'error') poll.error = err
    }
    if (g !== gen) return
    if (!terminal.value) startPolling()
  }

  function closeRun() {
    gen++
    ctl.abort()
    ctl = new AbortController()
    stopPolling()
    runId.value = null
    detail.value = idle()
    graph.value = null
    events.value = []
    lastId.value = null
    selectedStep.value = null
    poll.error = null
    poll.errors = 0
    poll.polls = 0
    action.value = null
    notice.value = null
  }

  // --- controls --------------------------------------------------------------------------------
  const action = shallowRef<ActionState | null>(null)
  const busy = ref(false)
  /** e.g. Aureon had already applied this action (Idempotent-Replayed) */
  const notice = ref<string | null>(null)

  /** Send a prepared control; on success the answer becomes the detail and polling resumes. */
  async function send(label: string, sig: string, prepared: PreparedControl): Promise<boolean> {
    const g = gen
    busy.value = true
    notice.value = null
    action.value = { label, sig, prepared, error: null }
    try {
      const { run: d, replayed } = await prepared.send()
      if (g !== gen) return true
      detail.value = { status: 'ready', data: d }
      action.value = null
      if (replayed) notice.value = `Aureon had already applied this ${label}; showing the run as it is now.`
      if (!isTerminalRun(d) && !poll.active) startPolling()
      else if (poll.active) {
        poll.delay = POLL_BASE_MS
        schedule(0)
      }
      return true
    } catch (e) {
      if (g !== gen) return false
      const err = toErrorState(e)
      action.value = { label, sig, prepared, error: err.status === 'error' ? err : null }
      return false
    } finally {
      busy.value = false
    }
  }

  /**
   * One user action = one Idempotency-Key. Asking again for exactly the same thing after a
   * retryable failure (network, 5xx, 429) re-sends it with the same key, so Aureon applies it at
   * most once; anything else (other inputs, or after a refusal) is a new action with a new key.
   */
  function act(label: string, inputs: unknown, make: (runId: string) => PreparedControl): Promise<boolean> {
    const id = runId.value
    if (!id) return Promise.resolve(false)
    const sig = JSON.stringify([label, id, inputs])
    const a = action.value
    const prepared = a && a.sig === sig && a.error?.retryable ? a.prepared : make(id)
    return send(label, sig, prepared)
  }

  const control = (a: ControlAction, reason?: string) => act(a, reason?.trim() || null, (id) => runtimeService.prepareControl(id, a, reason))
  const retry = (stepKeys?: string[], paused = false) =>
    act('retry', [stepKeys ?? null, paused], (id) => runtimeService.prepareRetry(id, stepKeys, paused))
  const reconcile = (stepId: string, decision: ReconcileDecision, note?: string) =>
    act('reconcile', [stepId, decision, note?.trim() || null], (id) => runtimeService.prepareReconcile(id, stepId, decision, note))
  /** Re-send the last failed action with its own Idempotency-Key (never a second action). */
  const resend = () => (action.value ? send(action.value.label, action.value.sig, action.value.prepared) : Promise.resolve(false))
  const dismissAction = () => (action.value = null)

  return {
    workflows, workflowId, status, offset, runs, loadWorkflows, loadRuns, setWorkflow, setStatus, page,
    runId, detail, graph, events, lastId, selectedStep, poll, run, terminal, openRun, closeRun, startPolling, stopPolling,
    action, busy, notice, control, retry, reconcile, resend, dismissAction,
  }
})
