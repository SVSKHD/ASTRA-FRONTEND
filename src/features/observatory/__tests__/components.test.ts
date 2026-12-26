/**
 * Agent Observatory views: unknown values read "unknown" (never 0), operations show Aureon's kind
 * and explanation, the AI switch is admin-only and goes through a confirm that PUTs the body,
 * attention items act, the layout follows the window width, and controls are the runtime's own.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useActions } from '@/features/actions'
import { useRuntime } from '@/features/runtime/store'
import { observatoryService } from '@/services/observatory'
import { runtimeService } from '@/services/runtime'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import AiCallRow from '../AiCallRow.vue'
import AiPolicyCard from '../AiPolicyCard.vue'
import AiPolicyDialog from '../AiPolicyDialog.vue'
import AiUsagePane from '../AiUsagePane.vue'
import LivePane from '../LivePane.vue'
import OperationsList from '../OperationsList.vue'
import ResourcesPane from '../ResourcesPane.vue'
import { useObservatory } from '../store'
import { aiCall, attention, operation, policy, runOperations, runSummary, runtimeRun, unmeasuredAnalytics } from './fixtures'

const page = <T>(items: T[]) => ({ items, total: items.length, limit: 20, offset: 0 })

beforeEach(() => {
  setActivePinia(createPinia())
  useAuth().user.role = 'user'
})
afterEach(() => {
  useObservatory().closeRun()
  vi.restoreAllMocks()
})

describe('unknown is never 0', () => {
  it('an AI call without tokens or cost reads unknown; the answering model "not reported"', () => {
    const w = mount(AiCallRow, { props: { call: aiCall() } })
    expect(w.find('[data-field="tokens"]').text()).toBe('unknown')
    expect(w.find('[data-field="cost"]').text()).toBe('unknown')
    expect(w.find('[data-field="model"]').text()).toContain('not reported')
  })
  it('a measured call shows its numbers and flags a different answering model', () => {
    const w = mount(AiCallRow, {
      props: { call: aiCall({ tokens_known: true, input_tokens: 1200, output_tokens: 30, cost_known: true, cost_usd: '0.0042', response_model: 'model-actual' }) },
    })
    expect(w.find('[data-field="tokens"]').text()).toBe('1,200 in · 30 out')
    expect(w.find('[data-field="cost"]').text()).toBe('$0.0042')
    expect(w.find('[data-field="model"]').text()).toMatch(/model-requested.*model-actual/)
    expect(w.find('[data-field="model"] .text-warn').exists()).toBe(true)
  })
  it('AI usage: null ratios, unmeasured tokens and cost read unknown, the estimate is labelled', async () => {
    const obs = useObservatory()
    obs.analytics = { status: 'ready', data: unmeasuredAnalytics() }
    obs.aiCalls = { status: 'ready', data: page([aiCall()]) }
    const w = mount(AiUsagePane)
    expect(w.findAll('[data-test="ratio-value"]').map((x) => x.text())).toEqual(['unknown', 'unknown'])
    expect(w.find('[data-test="ai-tokens"]').text()).toBe('unknown')
    expect(w.find('[data-test="ai-cost"]').text()).toBe('unknown')
    expect(w.findAll('[data-test="breakdown-row"] [data-field]').map((x) => x.text())).toEqual(['unknown', 'unknown'])
    expect(w.find('[data-test="estimate"]').text()).toMatch(/≈ 4 avoided AI calls \(estimate\).*How: plugins replacing/)
    expect(w.find('[data-test="ratio-python"]').text()).not.toMatch(/0\.0%/)
  })
  it('Resources: unmeasured CPU, memory, queue and durations read unknown with the unmeasured count; storage is not invented', () => {
    const obs = useObservatory()
    obs.analytics = { status: 'ready', data: unmeasuredAnalytics() }
    const w = mount(ResourcesPane)
    for (const f of ['duration-p50', 'duration-p95']) expect(w.find(`[data-field="${f}"]`).text()).toBe('unknown')
    expect(w.find('[data-field="cpu"]').text()).toBe('unknown (3 executions not measured)')
    expect(w.find('[data-field="memory"]').text()).toBe('unknown (3 executions not measured)')
    expect(w.find('[data-field="queue"]').text()).toBe('unknown · unknown (3 executions not measured)')
    // storage not read yet: nothing is shown as a number
    expect(w.find('[data-field="store-free"]').exists()).toBe(false)
  })
  it('Resources: storage free space unknown for a non-admin, usage against quota, failed verification flagged', () => {
    const obs = useObservatory()
    obs.analytics = { status: 'ready', data: unmeasuredAnalytics() }
    obs.storage = {
      status: 'ready',
      data: {
        enabled: true, available: true, code: 'ok', message: 'available', root: null, free_bytes: null, total_bytes: null,
        max_object_bytes: 512 * 1024 ** 2, quota_bytes_per_agent: 5 * 1024 ** 3, retention_days: 90,
        usage: [{ agent_id: 'agent.notes', stored_objects: 2, stored_bytes: 1024 ** 3, writing_objects: 1, reserved_bytes: 1024 ** 3, quota_bytes: 4 * 1024 ** 3, verify_failed: 1 }],
      },
    }
    const w = mount(ResourcesPane)
    expect(w.find('[data-field="store-state"]').text()).toBe('Available')
    expect(w.find('[data-field="store-free"]').text()).toBe('unknown')
    const row = w.find('[data-agent="agent.notes"]')
    expect(row.find('[data-field="used"]').text()).toMatch(/^2(\.0)? GiB of 4(\.0)? GiB$/)
    expect(row.find('[role="meter"]').attributes('aria-valuenow')).toBe('50')
    expect(row.find('[data-field="verify-failed"]').text()).toBe('1 failed checksum verification')
    expect(row.text()).toMatch(/1 being written/)
  })
  it('Resources: an unavailable store says why, with no usage invented', () => {
    const obs = useObservatory()
    obs.analytics = { status: 'ready', data: unmeasuredAnalytics() }
    obs.storage = {
      status: 'ready',
      data: {
        enabled: false, available: false, code: 'disabled', message: 'unavailable', root: null, free_bytes: null, total_bytes: null,
        max_object_bytes: 1, quota_bytes_per_agent: 1, retention_days: 90, usage: [],
      },
    }
    const w = mount(ResourcesPane)
    expect(w.find('[data-field="store-state"]').text()).toBe('Switched off on this Aureon')
    expect(w.find('[data-test="store-usage-none"]').exists()).toBe(true)
    expect(w.find('[data-test="store-usage"]').exists()).toBe(false)
  })
  it('Resources: no runtime block at all says so, never zeros', () => {
    const obs = useObservatory()
    obs.analytics = { status: 'ready', data: unmeasuredAnalytics({ runtime: null }) }
    const w = mount(ResourcesPane)
    expect(w.find('[data-test="runtime-none"]').exists()).toBe(true)
    expect(w.find('[data-test="runtime"]').exists()).toBe(false)
  })
})

describe('operations', () => {
  it('shows Aureon’s kind as a badge with its explanation, counts and run flags', () => {
    const ops = runOperations(
      [
        operation('python', 'Ran the parse plugin; no model call.', { plugin_ai_usage: 'none', replaces_ai_purpose: 'extract' }),
        operation('ai', 'Called a model to summarise.', { ai_calls: [aiCall()], ai_totals: { calls: 1, input_tokens: 0, output_tokens: 0, tokens_unknown_calls: 1, cost_known_usd: '0', cost_unknown_calls: 1 } }),
        operation('not_run', 'Skipped: upstream failed.'),
        operation('unknown', 'Aureon has no execution record for this step.'),
      ],
      { ai_switched_off: true, paused: true },
    )
    const w = mount(OperationsList, { props: { ops } })
    const rows = w.findAll('[data-test="operation"]')
    expect(rows.map((r) => r.attributes('data-kind'))).toEqual(['python', 'ai', 'not_run', 'unknown'])
    expect(rows.map((r) => r.find('[data-test="op-kind"]').text())).toEqual(['codePython', 'auto_awesomeAI', 'blockNot run', 'helpNot recorded'])
    expect(rows.map((r) => r.find('[data-test="op-explanation"]').text())).toEqual([
      'Ran the parse plugin; no model call.',
      'Called a model to summarise.',
      'Skipped: upstream failed.',
      'Aureon has no execution record for this step.',
    ])
    expect(rows[0].find('[data-test="op-replaces"]').text()).toContain('extract')
    expect(rows[1].find('[data-test="op-ai-totals"]').text()).toBe('1 AI call · tokens unknown · cost unknown')
    expect(w.find('[data-test="op-counts"]').text()).toBe('Python 1AI 1Not run 1Not recorded 1')
    expect(w.find('[data-test="op-ai-off"]').exists()).toBe(true)
    expect(w.find('[data-test="op-paused"]').exists()).toBe(true)
    expect(w.find('[data-test="op-python-only"]').text()).toContain('AI allowed')
  })
})

describe('AI switch', () => {
  it('non-admins see the policy read-only', async () => {
    vi.spyOn(observatoryService, 'aiPolicy').mockResolvedValue(policy())
    const w = mount(AiPolicyCard, { props: { workflowId: 'wf.test' } })
    await flushPromises()
    expect(w.find('[role="switch"]').exists()).toBe(false)
    expect(w.find('[data-test="policy-readonly"]').text()).toBe('AI on')
    expect(w.text()).toContain('Only an admin can switch it')
  })
  it('admins flip it only through the confirm dialog, which PUTs {ai_enabled, reason}', async () => {
    useAuth().user.role = 'admin'
    const ui = useUi()
    vi.spyOn(observatoryService, 'aiPolicy').mockResolvedValue(policy())
    const put = vi.spyOn(observatoryService, 'setAiPolicy').mockResolvedValue(policy({ ai_enabled: false, effective_new_runs: 'python_only', reason: 'unused', changed_at: new Date().toISOString() }))
    const card = mount(AiPolicyCard, { props: { workflowId: 'wf.test' } })
    await flushPromises()
    await card.find('[role="switch"]').trigger('click')
    // nothing changed yet: the switch asked
    expect(put).not.toHaveBeenCalled()
    expect(card.find('[role="switch"]').attributes('aria-checked')).toBe('true')
    expect(ui.stack).toContain('obsAiPolicy')
    expect(ui.props.obsAiPolicy).toEqual({ workflowId: 'wf.test', enable: false })

    const dlg = mount(AiPolicyDialog, { props: ui.props.obsAiPolicy as { workflowId: string; enable: boolean } })
    expect(dlg.find('[data-test="policy-confirm-text"]').text()).toMatch(/New runs of this workflow will be Python-only.*already exist keep their setting/)
    await dlg.find('[data-test="policy-reason"]').setValue('unused')
    await dlg.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(put).toHaveBeenCalledWith('wf.test', { ai_enabled: false, reason: 'unused' })
    expect(ui.stack).not.toContain('obsAiPolicy')
    expect(card.find('[role="switch"]').attributes('aria-checked')).toBe('false')
    expect(card.find('[data-test="policy-effect"]').text()).toMatch(/Python-only: AI is switched off/)
  })
  it('a refusal stays in the dialog with Aureon’s reason', async () => {
    useAuth().user.role = 'admin'
    const { ApiError } = await import('@/api/client')
    vi.spyOn(observatoryService, 'setAiPolicy').mockRejectedValue(new ApiError(403, 'Only an admin can switch AI for a workflow.', 'admin_required'))
    const ui = useUi()
    ui.open('obsAiPolicy', { workflowId: 'wf.test', enable: false })
    const dlg = mount(AiPolicyDialog, { props: { workflowId: 'wf.test', enable: false } })
    await dlg.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(dlg.find('[data-test="policy-error"]').text()).toBe('Only an admin can switch AI for a workflow.')
    expect(ui.stack).toContain('obsAiPolicy')
  })
})

/** Live with a fake Aureon behind the observatory and runtime services. */
function liveWith(items = [runSummary()], att = [attention('paused')]) {
  vi.spyOn(observatoryService, 'attention').mockResolvedValue(att)
  vi.spyOn(observatoryService, 'runs').mockResolvedValue(page(items))
  vi.spyOn(observatoryService, 'operations').mockResolvedValue(runOperations([operation('python', 'Ran a plugin.')]))
  vi.spyOn(runtimeService, 'run').mockImplementation(async (id) => runtimeRun(id))
  vi.spyOn(runtimeService, 'events').mockResolvedValue({ items: [], last_id: null })
  vi.spyOn(runtimeService, 'graph').mockResolvedValue(null)
  const obs = useObservatory()
  void obs.loadSection('live')
  return obs
}

describe('attention', () => {
  it('admins open the approvals inbox for a run awaiting approval; paused and failed open the run', async () => {
    useAuth().user.role = 'admin'
    const inbox = vi.spyOn(useActions(), 'openInbox').mockImplementation(() => {})
    const items = [attention('awaiting_approval'), attention('paused'), attention('failed')]
    const obs = liveWith([], items)
    const w = mount(LivePane)
    await flushPromises()
    const rows = w.findAll('[data-test="attention-item"]')
    expect(rows.map((r) => r.attributes('data-reason'))).toEqual(['awaiting_approval', 'paused', 'failed'])
    await rows[0].find('[data-test="attention-approvals"]').trigger('click')
    expect(inbox).toHaveBeenCalledOnce()
    await rows[2].find('[data-test="attention-open"]').trigger('click')
    await flushPromises()
    expect(obs.selectedId).toBe(items[2].run.id)
    expect(observatoryService.operations).toHaveBeenCalledWith(items[2].run.id)
    expect(useRuntime().runId).toBe(items[2].run.id)
  })
  it('non-admins are not offered the approvals inbox', async () => {
    liveWith([], [attention('awaiting_approval')])
    const w = mount(LivePane)
    await flushPromises()
    expect(w.find('[data-test="attention-approvals"]').exists()).toBe(false)
    expect(w.find('[data-test="attention-item"]').text()).toContain('Awaiting an admin’s approval')
  })
})

describe('layout', () => {
  it('desktop shows the list and the run side by side', async () => {
    useUi().width = 1300
    liveWith()
    const w = mount(LivePane)
    await flushPromises()
    expect(w.find('[data-test="live"]').attributes('data-layout')).toBe('wide')
    expect(w.find('[data-test="live-list"]').exists()).toBe(true)
    expect(w.find('[data-test="live-run"]').exists()).toBe(true)
  })
  it('phones show one pane at a time, with a way back', async () => {
    useUi().width = 600
    const run = runSummary()
    const obs = liveWith([run])
    const w = mount(LivePane)
    await flushPromises()
    expect(w.find('[data-test="live"]').attributes('data-layout')).toBe('narrow')
    expect(w.find('[data-test="live-run"]').exists()).toBe(false)
    await w.find('[data-test="run-row"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="live-list"]').exists()).toBe(false)
    expect(w.find('[data-test="live-run"]').exists()).toBe(true)
    await w.find('[data-test="back-to-runs"]').trigger('click')
    expect(obs.selectedId).toBe(null)
    expect(w.find('[data-test="live-list"]').exists()).toBe(true)
  })
})

describe('controls are the runtime workspace’s own', () => {
  it('pause, resume and cancel go through the runtime service and its confirm dialog', async () => {
    useUi().width = 1300
    const run = runSummary()
    liveWith([run], [])
    const sent: string[] = []
    const prepare = vi.spyOn(runtimeService, 'prepareControl').mockImplementation((id, action) => ({
      idempotencyKey: `k-${action}`,
      send: async () => {
        sent.push(action)
        return { run: runtimeRun(id, { paused: action === 'pause' }), replayed: false }
      },
    }))
    const w = mount(LivePane)
    await flushPromises()
    await w.find('[data-test="run-row"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="operations"]').exists()).toBe(true)
    expect(w.find('[data-test="open-runtime"]').exists()).toBe(true)

    await w.find('[data-test="pause"]').trigger('click')
    await flushPromises()
    expect(prepare).toHaveBeenLastCalledWith(run.id, 'pause', undefined)
    await w.find('[data-test="resume"]').trigger('click')
    await flushPromises()
    expect(prepare).toHaveBeenLastCalledWith(run.id, 'resume', undefined)
    expect(sent).toEqual(['pause', 'resume'])

    await w.find('[data-test="cancel"]').trigger('click')
    expect(useUi().stack).toContain('rtConfirm')
    expect(useUi().props.rtConfirm).toEqual({ kind: 'cancel' })
  })
  it('a run that is not on the graph engine has no "Open in Runtime" link', async () => {
    useUi().width = 1300
    const run = runSummary()
    liveWith([run], [])
    vi.mocked(runtimeService.run).mockImplementation(async (id) => runtimeRun(id, { engine: 'sequential' }))
    const w = mount(LivePane)
    await flushPromises()
    await w.find('[data-test="run-row"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="run-detail"]').exists()).toBe(true)
    expect(w.find('[data-test="open-runtime"]').exists()).toBe(false)
  })
})

describe('states', () => {
  it('mock mode says not connected; a missing route says it needs a server update', async () => {
    const { ApiError } = await import('@/api/client')
    const { NEEDS_SERVER_UPDATE } = await import('@/services/observatory')
    vi.spyOn(observatoryService, 'attention').mockRejectedValue(new ApiError(404, NEEDS_SERVER_UPDATE, 'needs_update'))
    vi.spyOn(observatoryService, 'runs').mockResolvedValue(null)
    void useObservatory().loadSection('live')
    const w = mount(LivePane)
    await flushPromises()
    expect(w.find('[data-test="attention"] [data-test="state-update"]').text()).toMatch(/Needs a server update/)
    expect(w.find('[data-test="runs"] [data-test="state-offline"]').text()).toMatch(/Not connected/)
  })
})
