/**
 * Agent Builder workspace state: Aureon's builder status, the requirement history, the open
 * requirement with its resolution, the open workflow proposal and plugin proposal, AI usage, and
 * the person's draft. Every value here is an Aureon answer; nothing is sampled or invented.
 *
 * One user action = one Idempotency-Key (`act`): asking again for exactly the same thing after a
 * retryable failure (network, 5xx, 429) re-sends it with the same key, so Aureon creates at most
 * one row; other inputs, or any press after a refusal, are a new action with a new key.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { idle, isEmptyList, load, loading, toErrorState, type ErrorState, type LoadState } from '@/features/observatory/contracts'
import { builderService, type Prepared, type Sent } from '@/services/builder'
import type {
  BuilderPluginProposal,
  BuilderProposal,
  BuilderRequirement,
  BuilderRequirementsPage,
  BuilderStatus,
  BuilderSubmit,
  BuilderUsage,
  ProposalMode,
  Resolution,
} from '@/services/builder.types'
import { workflowsService, type RunStarted } from '@/services/workflows'
import { rowsToParams, type ParamRow } from './format'

export const HISTORY_PAGE = 20
export type BuilderSection = 'requirement' | 'discovery' | 'designer' | 'plugin' | 'execution' | 'ai'
export const SECTIONS: { k: BuilderSection; l: string; i: string }[] = [
  { k: 'requirement', l: 'Requirement', i: 'edit_note' },
  { k: 'discovery', l: 'Discovery', i: 'travel_explore' },
  { k: 'designer', l: 'Workflow', i: 'account_tree' },
  { k: 'plugin', l: 'Plugin', i: 'extension' },
  { k: 'execution', l: 'Run', i: 'play_circle' },
  { k: 'ai', l: 'AI use', i: 'receipt_long' },
]

interface ActionState {
  label: string
  sig: string
  prepared: Prepared<unknown>
  error: ErrorState | null
}

const isDisabled = (s: LoadState<unknown> | ErrorState | null | undefined) => !!s && s.status === 'error' && s.apiCode === 'builder_disabled'

export const useBuilder = defineStore('builder', () => {
  const section = ref<BuilderSection>('requirement')
  const mock = builderService.mock

  // --- reads -----------------------------------------------------------------------------------
  const status = ref<LoadState<BuilderStatus>>(idle())
  const history = ref<LoadState<BuilderRequirementsPage>>(idle())
  const historyOffset = ref(0)
  const requirement = ref<LoadState<BuilderRequirement>>(idle())
  const proposal = ref<LoadState<BuilderProposal>>(idle())
  const plugin = ref<LoadState<BuilderPluginProposal>>(idle())
  const usage = ref<LoadState<BuilderUsage>>(idle())
  const preview = ref<LoadState<Resolution>>(idle())

  const req = computed(() => (requirement.value.status === 'ready' ? requirement.value.data : null))
  const prop = computed(() => (proposal.value.status === 'ready' ? proposal.value.data : null))
  const plug = computed(() => (plugin.value.status === 'ready' ? plugin.value.data : null))
  const stat = computed(() => (status.value.status === 'ready' ? status.value.data : null))

  // a newer load of the same kind wins
  const seq = { requirement: 0, proposal: 0, plugin: 0, history: 0, preview: 0 }

  async function loadStatus() {
    status.value = loading()
    status.value = await load(() => builderService.status())
  }
  async function loadHistory(offset = historyOffset.value) {
    const n = ++seq.history
    historyOffset.value = Math.max(0, offset)
    history.value = loading()
    const out = await load(() => builderService.requirements({ limit: HISTORY_PAGE, offset: historyOffset.value }), isEmptyList)
    if (n === seq.history) history.value = out
  }
  const pageHistory = (dir: 1 | -1) => loadHistory(historyOffset.value + dir * HISTORY_PAGE)

  const reqId = ref<string | null>(null)
  async function openRequirement(id: string, opts: { quiet?: boolean } = {}) {
    const n = ++seq.requirement
    reqId.value = id
    if (!opts.quiet || requirement.value.status !== 'ready') requirement.value = loading()
    const out = await load(() => builderService.requirement(id))
    if (n !== seq.requirement) return
    requirement.value = out
    if (opts.quiet) return
    // the newest revision and plugin proposal of this requirement, if any
    const r = out.status === 'ready' ? out.data : null
    proposal.value = idle()
    plugin.value = idle()
    const latest = r?.proposals.at(-1)
    if (latest) void openProposal(latest.id)
    const pp = r?.plugin_proposals.at(-1)
    if (pp) void openPlugin(pp.id)
  }
  const retryRequirement = () => (reqId.value ? openRequirement(reqId.value) : Promise.resolve())
  async function openProposal(id: string) {
    const n = ++seq.proposal
    proposal.value = loading()
    const out = await load(() => builderService.proposal(id))
    if (n === seq.proposal) proposal.value = out
  }
  async function openPlugin(id: string) {
    const n = ++seq.plugin
    plugin.value = loading()
    const out = await load(() => builderService.pluginProposal(id))
    if (n === seq.plugin) plugin.value = out
  }
  async function loadUsage() {
    usage.value = loading()
    usage.value = await load(() => builderService.usage())
  }
  /** Deterministic discovery for the draft text (GET /capabilities): nothing is saved. */
  async function previewDraft() {
    const q = draft.text.trim()
    if (!q) return
    const n = ++seq.preview
    preview.value = loading()
    const out = await load(async () => (await builderService.capabilities(q))?.resolution ?? null)
    if (n === seq.preview) preview.value = out
  }

  function init() {
    void loadStatus()
    void loadHistory(0)
  }

  // --- the person's draft --------------------------------------------------------------------------
  /** AI is off unless the person switches it on for this request (ai_mode "off"). */
  const draft = reactive({ text: '', rows: [{ key: '', value: '' }] as ParamRow[], aiAllowed: false })
  const draftParams = computed(() => rowsToParams(draft.rows))
  function newDraft() {
    draft.text = ''
    draft.rows = [{ key: '', value: '' }]
    draft.aiAllowed = false
    preview.value = idle()
  }
  /** Add a parameter row for a name the resolution asked for (focus moves to its value). */
  function addParam(name: string) {
    const blank = draft.rows.findIndex((r) => !r.key.trim() && !r.value.trim())
    if (draft.rows.some((r) => r.key.trim() === name)) return
    if (blank >= 0) draft.rows[blank] = { key: name, value: '' }
    else draft.rows.push({ key: name, value: '' })
  }

  // --- actions ---------------------------------------------------------------------------------
  const action = shallowRef<ActionState | null>(null)
  const busy = ref(false)
  const notice = ref<string | null>(null)
  const lastSubmit = shallowRef<BuilderSubmit | null>(null)
  const lastRun = shallowRef<RunStarted | null>(null)

  async function send<T>(label: string, sig: string, prepared: Prepared<T>, done: (s: Sent<T>) => void | Promise<void>): Promise<boolean> {
    busy.value = true
    notice.value = null
    action.value = { label, sig, prepared: prepared as Prepared<unknown>, error: null }
    try {
      const out = await prepared.send()
      action.value = null
      if (out.replayed) notice.value = `Aureon had already done this ${label}; showing the result it kept.`
      await done(out)
      return true
    } catch (e) {
      const err = toErrorState(e)
      action.value = { label, sig, prepared: prepared as Prepared<unknown>, error: err.status === 'error' ? err : null }
      return false
    } finally {
      busy.value = false
    }
  }
  function act<T>(label: string, inputs: unknown, make: () => Prepared<T>, done: (s: Sent<T>) => void | Promise<void>): Promise<boolean> {
    const sig = JSON.stringify([label, inputs])
    const a = action.value
    const prepared = a && a.sig === sig && a.error?.retryable ? (a.prepared as Prepared<T>) : make()
    return send(label, sig, prepared, done)
  }
  /** Re-send the last failed action with its own Idempotency-Key (never a second action). */
  const resend = () => {
    const a = action.value
    if (!a) return Promise.resolve(false)
    return send(a.label, a.sig, a.prepared, pendingDone.get(a.sig) ?? (() => {}))
  }
  const pendingDone = new Map<string, (s: Sent<unknown>) => void | Promise<void>>()
  const remember = <T>(label: string, inputs: unknown, make: () => Prepared<T>, done: (s: Sent<T>) => void | Promise<void>) => {
    pendingDone.set(JSON.stringify([label, inputs]), done as (s: Sent<unknown>) => void | Promise<void>)
    return act(label, inputs, make, done)
  }
  const dismissAction = () => (action.value = null)

  /** POST /requirements: the deterministic resolution (no model call). */
  function describe() {
    const text = draft.text.trim()
    const { params } = draftParams.value
    const ai_mode = draft.aiAllowed ? ('allowed' as const) : ('off' as const)
    if (!text) return Promise.resolve(false)
    const body = { text, params, ai_mode }
    return remember('requirement', body, () => builderService.prepareRequirement(body), ({ data }) => {
      seq.requirement++
      reqId.value = data.id
      requirement.value = { status: 'ready', data }
      proposal.value = idle()
      plugin.value = idle()
      lastSubmit.value = null
      lastRun.value = null
      section.value = 'discovery'
      void loadHistory(0)
    })
  }

  const refreshRequirement = () => (req.value ? openRequirement(req.value.id, { quiet: true }) : Promise.resolve())

  /** POST /requirements/{id}/proposals: reuse / compose (never AI) or ai (only when allowed). */
  function propose(mode: ProposalMode, workflow?: { id: string; version: number }) {
    const r = req.value
    if (!r) return Promise.resolve(false)
    const body = { mode, params: r.params, ...(workflow ? { workflow_id: workflow.id, workflow_version: workflow.version } : {}) }
    return remember('proposal', [r.id, body], () => builderService.prepareProposal(r.id, body), ({ data }) => {
      seq.proposal++
      proposal.value = { status: 'ready', data }
      section.value = 'designer'
      void refreshRequirement()
    })
  }

  /** POST /proposals/{id}/revisions with a patch: a new immutable revision, validated by Aureon. */
  function revise(patch: Record<string, unknown>, note?: string) {
    const p = prop.value
    if (!p) return Promise.resolve(false)
    const body = { patch, ...(note?.trim() ? { note: note.trim() } : {}) }
    return remember('revision', [p.id, body], () => builderService.prepareRevision(p.id, body), ({ data }) => {
      seq.proposal++
      proposal.value = { status: 'ready', data }
      void refreshRequirement()
    })
  }

  /** POST /proposals/{id}/submit: files the approval; it is decided in the approvals inbox. */
  function submit() {
    const p = prop.value
    if (!p) return Promise.resolve(false)
    return remember('approval request', [p.id], () => builderService.prepareSubmit(p.id), async ({ data }) => {
      lastSubmit.value = data
      await openProposal(p.id)
      void refreshRequirement()
    })
  }
  const recheckApproval = () => (prop.value ? openProposal(prop.value.id) : Promise.resolve())

  /** POST /requirements/{id}/gaps/{key}/spec: the deterministic specification of a missing plugin. */
  function specify(gapKey: string, overrides: Record<string, unknown> = {}) {
    const r = req.value
    if (!r) return Promise.resolve(false)
    return remember('specification', [r.id, gapKey, overrides], () => builderService.prepareSpec(r.id, gapKey, overrides), ({ data }) => {
      seq.plugin++
      plugin.value = { status: 'ready', data }
      section.value = 'plugin'
      void refreshRequirement()
    })
  }
  function generate() {
    const p = plug.value
    if (!p) return Promise.resolve(false)
    return remember('generation', [p.id], () => builderService.prepareGenerate(p.id), ({ data }) => {
      seq.plugin++
      plugin.value = { status: 'ready', data }
      void refreshRequirement()
    })
  }
  function register() {
    const p = plug.value
    if (!p) return Promise.resolve(false)
    return remember('registration', [p.id], () => builderService.prepareRegister(p.id), ({ data }) => {
      seq.plugin++
      plugin.value = { status: 'ready', data }
      void refreshRequirement()
    })
  }

  /** The existing run API (POST /api/v1/workflows/{id}/versions/{v}/runs). */
  function run(workflowId: string, version: number, inputs: Record<string, unknown>) {
    const make = (): Prepared<RunStarted> => {
      const p = workflowsService.prepareRun(workflowId, version, { inputs })
      return {
        idempotencyKey: p.idempotencyKey,
        send: async () => {
          const d = await p.start()
          return { data: d, replayed: d.created === false }
        },
      }
    }
    return remember('run', [workflowId, version, inputs], make, ({ data }) => {
      lastRun.value = data
      void loadUsage()
    })
  }

  /** The builder is switched off on this Aureon (status says so, or a route answered 503 builder_disabled). */
  const disabled = computed(
    () =>
      (status.value.status === 'ready' && !status.value.data.enabled) ||
      [history.value, requirement.value, proposal.value, plugin.value, usage.value, preview.value].some(isDisabled) ||
      isDisabled(action.value?.error),
  )

  function reset() {
    for (const k of Object.keys(seq) as (keyof typeof seq)[]) seq[k]++
    section.value = 'requirement'
    status.value = idle()
    history.value = idle()
    historyOffset.value = 0
    reqId.value = null
    requirement.value = idle()
    proposal.value = idle()
    plugin.value = idle()
    usage.value = idle()
    preview.value = idle()
    action.value = null
    notice.value = null
    lastSubmit.value = null
    lastRun.value = null
    pendingDone.clear()
    newDraft()
  }

  return {
    mock, section, status, history, historyOffset, requirement, proposal, plugin, usage, preview, req, prop, plug, stat,
    loadStatus, loadHistory, pageHistory, reqId, openRequirement, retryRequirement, openProposal, openPlugin, loadUsage, previewDraft, init,
    draft, draftParams, newDraft, addParam,
    action, busy, notice, lastSubmit, lastRun, resend, dismissAction,
    describe, propose, revise, submit, recheckApproval, specify, generate, register, run, disabled, reset,
  }
})
