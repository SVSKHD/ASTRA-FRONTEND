/**
 * Runtime components: the DAG draws levels and parallel groups, nulls read "unknown", controls
 * follow the run's status, and destructive controls go through a confirm dialog.
 */
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { RuntimeRunDetail, RuntimeStep } from '@/services/runtime.types'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { layoutDag } from '../dag'
import RunDetail from '../RunDetail.vue'
import RuntimeConfirmDialog from '../RuntimeConfirmDialog.vue'
import StepDag from '../StepDag.vue'
import StepPanel from '../StepPanel.vue'
import { useRuntime } from '../store'

function step(key: string, extra: Partial<RuntimeStep> = {}): RuntimeStep {
  return {
    id: crypto.randomUUID(), key, name: key, status: 'pending', skip_reason: null, parent_key: null, iteration_index: null,
    depends_on: [], trigger_rule: null, condition: null, plugin_id: null, plugin_version: null, isolation: null, python_only: null,
    attempt: null, max_attempts: null, error_code: null, execution_id: null, approval_request_id: null, artifact_refs: null,
    ready_at: null, started_at: null, finished_at: null, queue_ms: null, duration_ms: null, cpu_ms: null, peak_memory_bytes: null,
    resource_source: null, checkpoint_seq: null, ...extra,
  }
}
function runOf(status: RuntimeRunDetail['status'], steps: RuntimeStep[], extra: Partial<RuntimeRunDetail> = {}): RuntimeRunDetail {
  return {
    id: crypto.randomUUID(), workflow_id: 'wf.' + crypto.randomUUID().slice(0, 6), workflow_version: 2, title: 'Run under test', status, paused: false,
    cancel_requested: false, engine: 'graph', python_only: true, created_at: new Date().toISOString(), finished_at: null, step_counts: {},
    ai_calls: 0, ai_tokens: 0, budget: null, budget_used: null, steps, edges: steps.flatMap((s) => s.depends_on.map((d) => ({ from: d, to: s.key }))),
    correlation_id: null, ...extra,
  }
}

beforeEach(() => setActivePinia(createPinia()))

describe('StepDag', () => {
  it('renders one node per step on its level, with the parallel count', () => {
    const steps = [step('a'), step('b', { depends_on: ['a'] }), step('c', { depends_on: ['a'] }), step('d', { depends_on: ['b', 'c'] })]
    const w = mount(StepDag, { props: { layout: layoutDag(steps, runOf('running', steps).edges), selected: null } })
    const nodes = w.findAll('[data-key]')
    expect(nodes.map((n) => [n.attributes('data-key'), n.attributes('data-level')])).toEqual([
      ['a', '0'], ['b', '1'], ['c', '1'], ['d', '2'],
    ])
    expect(w.find('[data-test="parallel-1"]').text()).toBe('2 in parallel')
    expect(w.find('[data-test="parallel-0"]').exists()).toBe(false)
    expect(w.findAll('path')).toHaveLength(4)
  })
  it('emits the selected key', async () => {
    const steps = [step('only')]
    const w = mount(StepDag, { props: { layout: layoutDag(steps, []), selected: null } })
    await w.find('[data-key="only"]').trigger('click')
    expect(w.emitted('select')).toEqual([['only']])
  })
})

describe('StepPanel', () => {
  it('every unmeasured value reads "unknown", never 0', () => {
    const w = mount(StepPanel, { props: { step: step('x'), isAdmin: false } })
    for (const f of ['Plugin', 'Isolation', 'Attempts', 'Queue time', 'Duration', 'CPU time', 'Peak memory', 'Measured by', 'Ready', 'Started', 'Finished', 'Execution id'])
      expect(w.find(`[data-field="${f}"]`).text(), f).toBe('unknown')
    expect(w.find('[data-field="Execution"]').text()).toBe('AI use not recorded')
    expect(w.text()).not.toMatch(/\b0 ms\b|\b0 B\b/)
  })
  it('shows measured values, the error code, the skip reason and artifacts', () => {
    const refs = [`artifact:${crypto.randomUUID()}`, `artifact:${crypto.randomUUID()}`]
    const w = mount(StepPanel, {
      props: {
        isAdmin: false,
        step: step('score', {
          status: 'failed', plugin_id: 'stats.score', plugin_version: '1.0.0', isolation: 'runsc', python_only: true, attempt: 2, max_attempts: 3,
          queue_ms: 0, duration_ms: 1500, cpu_ms: 700, peak_memory_bytes: 2048, resource_source: 'cgroup', checkpoint_seq: 4,
          error_code: 'timed_out', skip_reason: 'upstream_failed', artifact_refs: refs,
        }),
      },
    })
    expect(w.find('[data-field="Plugin"]').text()).toBe('stats.score@1.0.0')
    expect(w.find('[data-field="Isolation"]').text()).toBe('runsc')
    expect(w.find('[data-field="Attempts"]').text()).toBe('2 of 3')
    expect(w.find('[data-field="Queue time"]').text()).toBe('0 ms')
    expect(w.find('[data-field="Peak memory"]').text()).toBe('2.0 KiB')
    expect(w.find('[data-field="Checkpoint"]').text()).toBe('seq 4')
    expect(w.find('[data-field="Execution"]').text()).toBe('Python only')
    expect(w.find('[data-test="step-error"]').text()).toContain('timed_out')
    expect(w.find('[data-test="skip-reason"]').text()).toMatch(/upstream step failed/)
    // artifact refs are opaque ids: plain text, never links
    expect(w.findAll('[data-test="artifacts"] li').map((li) => li.text())).toEqual(refs)
    expect(w.findAll('a')).toHaveLength(0)
  })
  it('reconcile is offered to admins on uncertain steps only; approvals link out', async () => {
    const u = step('pay', { status: 'uncertain', approval_request_id: crypto.randomUUID() })
    const admin = mount(StepPanel, { props: { step: u, isAdmin: true } })
    await admin.find('[data-test="reconcile"]').trigger('click')
    expect(admin.emitted('reconcile')).toHaveLength(1)
    await admin.find('[data-test="approval"]').trigger('click')
    expect(admin.emitted('approval')).toEqual([[u.approval_request_id]])
    expect(mount(StepPanel, { props: { step: u, isAdmin: false } }).find('[data-test="reconcile"]').exists()).toBe(false)
    expect(mount(StepPanel, { props: { step: step('ok', { status: 'failed' }), isAdmin: true } }).find('[data-test="reconcile"]').exists()).toBe(false)
    const seq = mount(StepPanel, { props: { step: step('1', { status: 'uncertain' }), isAdmin: true, engine: 'sequential' } })
    expect(seq.find('[data-test="reconcile"]').exists()).toBe(false)
    expect(seq.text()).toContain('Sequential runs can’t be reconciled.')
  })
})

describe('RunDetail controls', () => {
  const mountRun = (r: RuntimeRunDetail) => {
    const rt = useRuntime()
    rt.runId = r.id
    rt.detail = { status: 'ready', data: r }
    return { w: mount(RunDetail), rt, ui: useUi() }
  }
  const disabled = (w: ReturnType<typeof mount>, t: string) => w.find(`[data-test="${t}"]`).attributes('disabled') !== undefined

  it('running: pause and cancel enabled, retry disabled', () => {
    const { w } = mountRun(runOf('running', [step('a', { status: 'running' })]))
    expect(disabled(w, 'pause')).toBe(false)
    expect(disabled(w, 'cancel')).toBe(false)
    expect(disabled(w, 'retry')).toBe(true)
    expect(w.find('[data-test="resume"]').exists()).toBe(false)
  })
  it('paused: resume shown and enabled', () => {
    const { w } = mountRun(runOf('running', [step('a')], { paused: true }))
    expect(w.find('[data-test="pause"]').exists()).toBe(false)
    expect(disabled(w, 'resume')).toBe(false)
  })
  it('succeeded: every control disabled', () => {
    const { w } = mountRun(runOf('succeeded', [step('a', { status: 'succeeded' })]))
    for (const t of ['pause', 'cancel', 'retry']) expect(disabled(w, t), t).toBe(true)
  })
  it('failed: retry enabled; cancel and retry open the confirm dialog, pause calls straight through', async () => {
    const { w, ui, rt } = mountRun(runOf('failed', [step('a', { status: 'failed' })]))
    expect(disabled(w, 'retry')).toBe(false)
    await w.find('[data-test="retry"]').trigger('click')
    expect(ui.isOpen('rtConfirm')).toBe(true)
    expect(ui.props.rtConfirm).toEqual({ kind: 'retry' })
    const r2 = runOf('running', [step('a', { status: 'running' })])
    rt.detail = { status: 'ready', data: r2 }
    await flushPromises()
    const control = vi.fn(async () => true)
    rt.control = control
    await w.find('[data-test="pause"]').trigger('click')
    expect(control).toHaveBeenCalledWith('pause')
    await w.find('[data-test="cancel"]').trigger('click')
    expect(ui.props.rtConfirm).toEqual({ kind: 'cancel' })
    expect(control).not.toHaveBeenCalledWith('cancel', expect.anything())
  })
  it('Python-only and AI numbers come from the run; null tokens read unknown', () => {
    const { w } = mountRun(runOf('succeeded', [], { python_only: true, ai_calls: 0, ai_tokens: null }))
    expect(w.find('[data-test="ai-indicator"]').text()).toContain('Python only')
    expect(w.find('[data-test="ai-calls"]').text()).toBe('AI calls 0')
    expect(w.find('[data-test="ai-tokens"]').text()).toBe('AI tokens unknown')
    expect(w.text()).toContain('This run has no steps recorded.')
    expect(w.text()).toContain('No trace events recorded yet.')
  })
  it('cancelled graph run with cancelled steps: retry enabled', () => {
    const { w } = mountRun(runOf('cancelled', [step('a', { status: 'succeeded' }), step('b', { status: 'cancelled', depends_on: ['a'] })]))
    expect(disabled(w, 'retry')).toBe(false)
    expect(disabled(w, 'cancel')).toBe(true)
  })
  it('budget pairs counters with limits; wall time is not shown', () => {
    const { w } = mountRun(
      runOf('running', [step('a')], { budget: { max_steps: 10, max_cpu_seconds: 2, max_wall_seconds: 60 }, budget_used: { steps: 3, cpu_ms: 250, ai_calls: 0 } }),
    )
    const rows = w.findAll('[data-test="budget"] > div').map((r) => r.text())
    expect(rows).toEqual(['Steps3 / 10', 'CPU time250 ms / 2.00 s', 'AI calls0 / no limit'])
    expect(w.text()).not.toMatch(/wall/i)
  })
  it('sequential run: no budget, AI use unknown, steps "1", "2" in a chain, and no retry', () => {
    const steps = [step('1', { status: 'succeeded' }), step('2', { status: 'failed', depends_on: ['1'] })]
    const { w } = mountRun(runOf('failed', steps, { engine: 'sequential', python_only: null, ai_calls: 0, ai_tokens: null, workflow_id: null, workflow_version: null }))
    expect(w.find('[data-test="budget-none"]').text()).toBe('Sequential runs don’t record a budget.')
    expect(w.find('[data-test="ai-indicator"]').text()).toContain('AI use not recorded')
    expect(w.find('[data-test="ai-indicator"]').text()).not.toContain('Python only')
    expect(w.find('[data-test="ai-calls"]').text()).toBe('AI calls 0')
    expect(w.find('[data-test="retry"]').exists()).toBe(false)
    expect(w.find('[data-test="sequential-note"]').exists()).toBe(true)
    expect(w.findAll('[data-key]').map((n) => [n.attributes('data-key'), n.attributes('data-level')])).toEqual([['1', '0'], ['2', '1']])
  })
  it('shows the notice when Aureon replays an already-applied action', async () => {
    const { w, rt } = mountRun(runOf('running', [step('a')]))
    rt.notice = 'Aureon had already applied this pause; showing the run as it is now.'
    await flushPromises()
    expect(w.find('[data-test="action-notice"]').text()).toContain('already applied')
  })
  it('admins can reconcile an uncertain step from its panel', async () => {
    const u = step('pay', { status: 'uncertain' })
    const { w, ui, rt } = mountRun(runOf('running', [u]))
    useAuth().user.role = 'admin'
    rt.selectedStep = 'pay'
    await flushPromises()
    await w.find('[data-test="reconcile"]').trigger('click')
    expect(ui.props.rtConfirm).toEqual({ kind: 'reconcile', stepId: u.id, stepKey: 'pay' })
  })
})

describe('RuntimeConfirmDialog', () => {
  const setup = (props: { kind: 'cancel' | 'retry' | 'reconcile'; stepId?: string; stepKey?: string }, r: RuntimeRunDetail) => {
    const rt = useRuntime()
    rt.runId = r.id
    rt.detail = { status: 'ready', data: r }
    const ui = useUi()
    ui.open('rtConfirm', { ...props })
    const fns = { control: vi.fn(async () => true), retry: vi.fn(async () => true), reconcile: vi.fn(async () => true) }
    Object.assign(rt, fns)
    return { w: mount(RuntimeConfirmDialog, { props }), ui, ...fns }
  }

  it('cancel: Back does nothing; confirm sends the reason and closes', async () => {
    const { w, ui, control } = setup({ kind: 'cancel' }, runOf('running', []))
    await w.find('[data-test="dismiss"]').trigger('click')
    expect(control).not.toHaveBeenCalled()
    expect(ui.isOpen('rtConfirm')).toBe(false)
    ui.open('rtConfirm', { kind: 'cancel' })
    await w.find('[data-test="reason"]').setValue('wrong inputs')
    await w.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(control).toHaveBeenCalledWith('cancel', 'wrong inputs')
    expect(ui.isOpen('rtConfirm')).toBe(false)
  })

  it('retry: all chosen = no step_keys; a subset sends those keys; none chosen cannot confirm', async () => {
    const steps = [step('a', { status: 'failed' }), step('b', { status: 'uncertain' }), step('c', { status: 'succeeded' })]
    const { w, retry } = setup({ kind: 'retry' }, runOf('failed', steps))
    const boxes = w.findAll('[data-test="retry-steps"] [role="checkbox"]')
    expect(boxes).toHaveLength(2)
    await w.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(retry).toHaveBeenLastCalledWith(undefined, false)
    await boxes[1].trigger('click')
    await w.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(retry).toHaveBeenLastCalledWith(['a'], false)
    await boxes[0].trigger('click')
    expect(w.find('[data-test="confirm"]').attributes('disabled')).toBeDefined()
  })

  it('retry: the pause state is an explicit choice, default run at once (F-1)', async () => {
    const steps = [step('a', { status: 'cancelled' })]
    const { w, retry } = setup({ kind: 'retry' }, runOf('cancelled', steps, { paused: true }))
    const note = () => w.find('[data-test="retry-pause-note"]').text()
    expect(note()).toContain('run right away')
    expect(note()).toContain('does not keep that pause')
    await w.find('[data-test="keep-paused"]').trigger('click')
    expect(note()).toContain('until you press Resume')
    await w.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(retry).toHaveBeenLastCalledWith(undefined, true)
  })

  it('reconcile needs a decision before it can confirm', async () => {
    const u = step('pay', { status: 'uncertain' })
    const { w, reconcile } = setup({ kind: 'reconcile', stepId: u.id, stepKey: 'pay' }, runOf('running', [u]))
    expect(w.find('[data-test="confirm"]').attributes('disabled')).toBeDefined()
    await w.find('[data-test="decision-not_done"]').trigger('click')
    await w.find('[data-test="confirm"]').trigger('click')
    await flushPromises()
    expect(reconcile).toHaveBeenCalledWith(u.id, 'not_done', '')
  })
})
