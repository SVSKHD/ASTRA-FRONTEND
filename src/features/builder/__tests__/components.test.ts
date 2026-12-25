/**
 * Builder workspace components and store against a fake builder service: every section's
 * loading / empty / error / blocked states, unknown (never 0), the AI switch off by default,
 * admin-only registration, the approval checkpoint, one Idempotency-Key per action, keyboard.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import { vRoving } from '@/interaction/roving'
import type { Prepared } from '@/services/builder'
import { useAuth } from '@/stores/auth'
import AiPane from '../AiPane.vue'
import BuilderDialog from '../BuilderDialog.vue'
import DesignerPane from '../DesignerPane.vue'
import DiscoveryPane from '../DiscoveryPane.vue'
import ExecutionPane from '../ExecutionPane.vue'
import PluginPane from '../PluginPane.vue'
import StateNote from '../StateNote.vue'
import { useBuilder } from '../store'
import { call, plugin, proposal, requirement, resolution, status } from './factories'

const fake = vi.hoisted(() => {
  const prepared = <T>(fn: () => Promise<T>) => {
    const key = `test-${crypto.randomUUID()}`
    return { idempotencyKey: key, send: vi.fn(async () => ({ data: await fn(), replayed: false })) }
  }
  return {
    prepared,
    svc: {
      mock: false,
      status: vi.fn(),
      capabilities: vi.fn(),
      requirements: vi.fn(),
      requirement: vi.fn(),
      proposal: vi.fn(),
      pluginProposal: vi.fn(),
      usage: vi.fn(),
      prepareRequirement: vi.fn(),
      prepareProposal: vi.fn(),
      prepareRevision: vi.fn(),
      prepareSubmit: vi.fn(),
      prepareSpec: vi.fn(),
      prepareGenerate: vi.fn(),
      prepareRegister: vi.fn(),
    },
  }
})
vi.mock('@/services/builder', () => ({ builderService: fake.svc }))

const global = { directives: { roving: vRoving } }
const page = (items: unknown[] = []) => ({ items, total: items.length, limit: 20, offset: 0 })

beforeEach(() => {
  setActivePinia(createPinia())
  for (const f of Object.values(fake.svc)) if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset()
  fake.svc.status.mockResolvedValue(status())
  fake.svc.requirements.mockResolvedValue(page())
  fake.svc.usage.mockResolvedValue({ creation: { calls: 0, blocked: 0, input_tokens: 0, output_tokens: 0, cost_usd: '0', unknown_cost_calls: 0, by_purpose: {} }, execution: { calls: 1, blocked: 0, input_tokens: null, output_tokens: null, cost_usd: null, unknown_cost_calls: 1, by_purpose: {} }, published_workflows: [], runs_counted: 1 })
})

describe('BuilderDialog', () => {
  it('AI is off by default and the requirement is sent with ai_mode "off"', async () => {
    const r = requirement()
    fake.svc.prepareRequirement.mockImplementation(() => fake.prepared(async () => r))
    const w = mount(BuilderDialog, { global, attachTo: document.body })
    await flushPromises()
    const toggle = w.find('[data-test="ai-toggle"]')
    expect(toggle.attributes('aria-checked')).toBe('false')
    expect(toggle.attributes('type')).toBe('button')
    await w.find('#bld-text').setValue('Compare products')
    // Ctrl+Enter in the text resolves it
    await w.find('#bld-text').trigger('keydown', { key: 'Enter', ctrlKey: true })
    await flushPromises()
    expect(fake.svc.prepareRequirement).toHaveBeenCalledWith({ text: 'Compare products', params: {}, ai_mode: 'off' })
    expect(useBuilder().section).toBe('discovery')
    expect(w.find('[role="tab"][aria-selected="true"]').attributes('data-section')).toBe('discovery')
    expect(w.find('[role="tabpanel"]').attributes('aria-labelledby')).toBe('bld-tab-discovery')
    w.unmount()
  })

  it('switching AI on sends "allowed"; clicking the switch does not submit the form', async () => {
    fake.svc.prepareRequirement.mockImplementation(() => fake.prepared(async () => requirement({ ai_mode: 'allowed' })))
    const w = mount(BuilderDialog, { global, attachTo: document.body })
    await flushPromises()
    await w.find('#bld-text').setValue('x')
    await w.find('[data-test="ai-toggle"]').trigger('click')
    expect(fake.svc.prepareRequirement).not.toHaveBeenCalled()
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(fake.svc.prepareRequirement).toHaveBeenCalledWith(expect.objectContaining({ ai_mode: 'allowed' }))
    w.unmount()
  })

  it('a switched-off builder shows the blocked state, from status or from a 503 builder_disabled', async () => {
    fake.svc.status.mockResolvedValue(status({ enabled: false }))
    let w = mount(BuilderDialog, { global })
    await flushPromises()
    expect(w.find('[data-test="disabled"]').exists()).toBe(true)
    expect(w.find('[role="tablist"]').exists()).toBe(false)
    w.unmount()

    setActivePinia(createPinia())
    fake.svc.status.mockResolvedValue(status())
    fake.svc.requirements.mockRejectedValue(new ApiError(503, 'off', 'builder_disabled'))
    w = mount(BuilderDialog, { global })
    await flushPromises()
    expect(w.find('[data-test="disabled"]').text()).toMatch(/builder_disabled/)
    w.unmount()
  })

  it('a failed action can be re-sent with the same key; a new press after a refusal gets a new key', async () => {
    const keys: string[] = []
    let n = 0
    fake.svc.prepareRequirement.mockImplementation(() => {
      const p = fake.prepared(async () => {
        n++
        if (n === 1) throw new ApiError(502, 'bad gateway')
        if (n === 2) throw new ApiError(422, 'Describe what the agent should do.', 'requirement_empty')
        return requirement()
      })
      keys.push(p.idempotencyKey)
      return p as Prepared<unknown>
    })
    const w = mount(BuilderDialog, { global })
    await flushPromises()
    const b = useBuilder()
    b.draft.text = 'x'
    await b.describe()
    await flushPromises()
    expect(w.find('[data-test="action-error"]').text()).toMatch(/bad gateway/)
    await b.describe() // same inputs after a retryable failure: same prepared action
    expect(keys).toHaveLength(1)
    await b.describe() // after a refusal: a new action
    expect(keys).toHaveLength(2)
    w.unmount()
  })
})

describe('DiscoveryPane', () => {
  it('shows the AI decision plainly and the reuse action', async () => {
    const b = useBuilder()
    const res = resolution({ outcome: 'reuse_workflow', workflows: [{ workflow_id: 'demo.products_compare', version: 2, title: 'Compare', score: 0.9, via: 'mapping', python_only: true, missing_inputs: [] }] })
    b.requirement = { status: 'ready', data: requirement({ resolution: res }) }
    const w = mount(DiscoveryPane, { global })
    expect(w.find('[data-test="ai-decision"]').text()).toMatch('AI needed: no — reuse demo.products_compare')
    expect(w.find('[data-field="blocked_by"]').text()).toBe('nothing')
    expect(w.find('[data-test="design-ai"]').attributes('disabled')).toBeDefined()
    fake.svc.prepareProposal.mockImplementation(() => fake.prepared(async () => proposal({ origin: 'reuse' })))
    await w.find('[data-test="reuse"]').trigger('click')
    expect(fake.svc.prepareProposal).toHaveBeenCalledWith(b.req!.id, { mode: 'reuse', params: {}, workflow_id: 'demo.products_compare', workflow_version: 2 })
  })
  it('a gap whose generation is refused shows the refusal and no spec action', () => {
    const b = useBuilder()
    const res = resolution({ outcome: 'capability_gap', gaps: [{ key: 'trade', capability: 'trade.execute', title: 'Trade', description: 'd', reason: 'r', generation_allowed: false, refusal: 'trade execution is out of scope' }] })
    b.requirement = { status: 'ready', data: requirement({ resolution: res }) }
    const w = mount(DiscoveryPane, { global })
    expect(w.find('[data-test="gap"]').text()).toMatch('trade execution is out of scope')
    expect(w.find('[data-test="specify"]').exists()).toBe(false)
  })
})

describe('DesignerPane', () => {
  it('draws the DAG, lists compile problems and blocked steps, and blocks submit', () => {
    const b = useBuilder()
    const p = proposal({ status: 'blocked', compile: { ...proposal().compile, problems: [{ code: 'plugin_draft', message: 'not active', step: 'b' }], blocked_steps: ['b'] } })
    b.proposal = { status: 'ready', data: p }
    const w = mount(DesignerPane, { global })
    expect(w.findAll('[data-key]').map((n) => n.attributes('data-level'))).toEqual(['0', '1'])
    expect(w.find('[data-test="problem"]').text()).toMatch(/plugin_draft.*not active.*step b/)
    expect(w.find('[data-test="blocked-steps"]').text()).toMatch('b')
    expect(w.find('[data-test="submit"]').exists()).toBe(false)
  })
  it('submitting asks first, then files the approval and links to the approvals inbox', async () => {
    const b = useBuilder()
    const p = proposal()
    b.proposal = { status: 'ready', data: p }
    fake.svc.prepareSubmit.mockImplementation(() => fake.prepared(async () => ({ proposal_id: p.id, status: 'submitted', approval_request_id: crypto.randomUUID(), approval_status: 'pending', workflow_id_to_publish: 'wf.new' })))
    fake.svc.proposal.mockResolvedValue({ ...p, status: 'submitted', approval_request_id: crypto.randomUUID(), approval_status: 'pending' })
    const w = mount(DesignerPane, { global })
    await w.find('[data-test="submit"]').trigger('click')
    expect(fake.svc.prepareSubmit).not.toHaveBeenCalled()
    await w.find('[data-test="submit-confirm"]').trigger('click')
    await flushPromises()
    expect(fake.svc.prepareSubmit).toHaveBeenCalledWith(p.id)
    expect(w.find('[data-test="approval-status"]').text()).toMatch('Approval pending')
    expect(w.find('[data-test="open-approvals"]').exists()).toBe(true)
  })
  it('editing a step parameter saves a revision patch', async () => {
    const b = useBuilder()
    b.proposal = { status: 'ready', data: proposal() }
    fake.svc.prepareRevision.mockImplementation(() => fake.prepared(async () => proposal({ revision: 2 })))
    const w = mount(DesignerPane, { global })
    await w.find('[data-key="a"]').trigger('click')
    await w.find('#bld-s-a-v0').setValue('5')
    await w.find('[data-test="save-revision"]').trigger('click')
    expect(fake.svc.prepareRevision).toHaveBeenCalledWith(expect.any(String), { patch: { set: [{ step: 'a', path: 'config.k', value: 5 }] } })
  })
})

describe('PluginPane', () => {
  const passed = () =>
    plugin({
      stage: 'static_passed', files: { 'plugin.py': 'def run(i, c):\n    return {}\n', 'tests/test_plugin.py': 'def test_x():\n    pass\n' }, manifest: { dependencies: [] },
      static_report: { version: '1', bundle_sha256: 'b', checks: [{ name: 'syntax', status: 'pass', problems: [] }, { name: 'imports', status: 'fail', problems: [{ code: 'forbidden_import', message: 'os', path: 'plugin.py', line: 1 }] }], passed: false, executable_tests: 'blocked', executable_tests_reason: 'sandbox_unavailable', digest: 'd' },
    })
  it('a non-admin sees Register disabled with the reason', () => {
    useAuth().user.role = 'user'
    useBuilder().plugin = { status: 'ready', data: passed() }
    const w = mount(PluginPane, { global })
    expect(w.find('[data-test="register"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-test="register-why"]').text()).toMatch('Only an admin')
  })
  it('an admin can register a statically passed package', async () => {
    useAuth().user.role = 'admin'
    const b = useBuilder()
    b.plugin = { status: 'ready', data: passed() }
    fake.svc.prepareRegister.mockImplementation(() => fake.prepared(async () => passed()))
    const w = mount(PluginPane, { global })
    const btn = w.find('[data-test="register"]')
    expect(btn.attributes('disabled')).toBeUndefined()
    await btn.trigger('click')
    expect(fake.svc.prepareRegister).toHaveBeenCalled()
  })
  it('shows checks with problems, blocked executable tests, no permissions and read-only source', () => {
    useBuilder().plugin = { status: 'ready', data: passed() }
    const w = mount(PluginPane, { global })
    expect(w.find('[data-check="imports"]').text()).toMatch(/Fail.*forbidden_import os · plugin.py:1/)
    expect(w.find('[data-test="exec-tests"]').text()).toBe('Executable tests: blocked (sandbox_unavailable)')
    expect(w.find('[data-field="permissions"]').text()).toBe('none')
    const code = w.find('[data-test="source"] [data-test="code"]')
    expect(code.text()).toMatch('def run')
    expect(w.find('[data-test="source"] textarea').exists()).toBe(false)
    expect(w.find('[data-test="source"] script').exists()).toBe(false)
  })
})

describe('ExecutionPane', () => {
  it('an unpublished proposal is not runnable; a published one runs through the existing run API', async () => {
    const b = useBuilder()
    b.requirement = { status: 'ready', data: requirement() }
    b.proposal = { status: 'ready', data: proposal() }
    const w = mount(ExecutionPane, { global })
    expect(w.find('[data-test="not-runnable"]').exists()).toBe(true)
    b.proposal = { status: 'ready', data: proposal({ status: 'published', published_workflow_id: 'wf.pub', published_version: 3 }) }
    await flushPromises()
    expect(w.find('[data-test="published-version"]').text()).toBe('wf.pub v3')
    expect(w.find('[data-test="run"]').exists()).toBe(true)
  })
})

describe('AiPane', () => {
  it('unknown tokens, cost and duration read "unknown", never 0; a measured 0 stays 0', async () => {
    const b = useBuilder()
    b.proposal = { status: 'ready', data: proposal({ ai_calls: [call({ id: 1 }), call({ id: 2, input_tokens: 10, output_tokens: 0, cost_usd: '0.0100', duration_ms: 0 })] }) }
    const w = mount(AiPane, { global })
    await flushPromises()
    const rows = w.findAll('[data-call]')
    expect(rows[0].find('[data-col="tokens"]').text()).toBe('unknown')
    expect(rows[0].find('[data-col="cost"]').text()).toBe('unknown')
    expect(rows[0].find('[data-col="duration"]').text()).toBe('unknown')
    expect(rows[0].find('[data-col="provider"]').text()).toBe('unknown')
    expect(rows[0].text()).not.toMatch(/\$0\.00|\b0 ms\b/)
    expect(rows[1].find('[data-col="tokens"]').text()).toBe('10 in · 0 out')
    expect(rows[1].find('[data-col="duration"]').text()).toBe('0 ms')
    const usage = w.find('[data-test="usage"]').text()
    expect(usage).toMatch('unknown (1 call without a recorded cost)')
  })
  it('says so when no call was made', () => {
    useBuilder().proposal = { status: 'ready', data: proposal() }
    expect(mount(AiPane, { global }).find('[data-test="no-calls"]').exists()).toBe(true)
  })
})

describe('StateNote', () => {
  it('loading, error (with retry), empty and not connected', async () => {
    expect(mount(StateNote, { props: { state: { status: 'loading' }, what: 'x' } }).find('[role="status"]').text()).toBe('Loading x…')
    const e = mount(StateNote, { props: { state: { status: 'error', code: 'server', message: 'down', retryable: true, httpStatus: 502 }, what: 'x' } })
    expect(e.find('[role="alert"]').text()).toMatch('down (HTTP 502)')
    await e.find('button').trigger('click')
    expect(e.emitted('retry')).toHaveLength(1)
    expect(mount(StateNote, { props: { state: { status: 'empty' }, what: 'rows', empty: 'Nothing.' } }).text()).toBe('Nothing.')
    const nc = mount(StateNote, { props: { state: { status: 'error', code: 'not_connected', message: 'Not connected to Aureon', retryable: false, httpStatus: 0 }, what: 'x' } })
    expect(nc.find('button').exists()).toBe(false)
  })
})
