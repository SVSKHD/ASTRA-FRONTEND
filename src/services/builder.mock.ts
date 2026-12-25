/**
 * MOCK Agent Builder adapter: development and screenshots only (`useMockAdapters()`), never used
 * against Aureon. Everything here is labelled "Mock" and generated in memory at run time (random
 * ids, no stored samples). It only imitates the shapes of /api/v1/builder so the workspace can be
 * exercised; it decides nothing and runs nothing.
 */
import { ApiError, mockDelay } from '@/api/client'
import type {
  BuilderAiCall,
  BuilderAiUsageSummary,
  BuilderCapabilitySearch,
  BuilderPluginProposal,
  BuilderProposal,
  BuilderProposalCreateIn,
  BuilderProposalRevisionIn,
  BuilderRequirement,
  BuilderRequirementIn,
  BuilderRequirementsPage,
  BuilderRequirementsQuery,
  BuilderStatus,
  BuilderSubmit,
  BuilderUsage,
  CompileReport,
  Resolution,
  StaticReport,
} from './builder.types'

const id = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const hex = () => id().replaceAll('-', '').slice(0, 16) + '…'
const sandbox = { available: false, reason: 'Mock: no approved gVisor (runsc) isolation on this mock server', required_isolation: 'runsc' }

const requirements = new Map<string, BuilderRequirement>()
const proposals = new Map<string, BuilderProposal>()
const plugins = new Map<string, BuilderPluginProposal>()
const calls: BuilderAiCall[] = []
let callSeq = 1

/** every answer is a copy, as from the network: callers never share the mock's own objects */
const out = <T>(x: T): T => structuredClone(x)

const notFound = () => new ApiError(404, 'Not found. It may belong to another account or have been removed.', 'not_found')

export async function mockStatus(): Promise<BuilderStatus> {
  await mockDelay(120)
  return {
    enabled: true,
    ai_enabled: true,
    ai_block: null,
    ai_model: 'mock-model',
    budget_usd: '5.00',
    budget_spent_usd: null,
    sandbox,
    generated_execution: 'blocked',
    max_attempts: 2,
  }
}

function resolve(text: string, params: Record<string, unknown>, aiMode: 'off' | 'allowed'): Resolution {
  const gap = /sentiment|tone|mood/i.test(text)
  const known = Object.entries(params).map(([name, value]) => ({ name, value, source: 'structured' as const, span: null }))
  if (!gap) {
    const missing = 'products' in params ? [] : ['products']
    return {
      resolver_version: '1',
      requirement_key: hex(),
      outcome: missing.length ? 'needs_parameters' : 'reuse_workflow',
      workflows: [
        {
          workflow_id: 'mock.products_compare',
          version: 3,
          title: 'Mock · Compare products',
          score: 0.92,
          via: 'pattern',
          pattern_id: 'compare_products',
          inputs: [{ name: 'products', type: 'array', required: true, description: 'Product names to compare' }],
          missing_inputs: missing,
          run_inputs: missing.length ? {} : { products: params.products },
          python_only: true,
          plugins: ['mock.table_join@1.0.0', 'mock.stats_rank@1.2.0'],
        },
      ],
      needs: [],
      gaps: [],
      params: known,
      missing_params: missing.map((name) => ({ name, type: 'array', required: true, description: 'Product names to compare' })),
      ambiguities: [],
      permissions: [],
      unmatched_terms: [],
      ai: { needed: false, reasons: [], allowed: false, blocked_by: null, explanation: 'Mock: an approved workflow matches; no AI needed.' },
      explanation: ['Mock: matched the known pattern "compare products".', ...(missing.length ? ['Mock: add the "products" parameter to run it.'] : [])],
    }
  }
  return {
    resolver_version: '1',
    requirement_key: hex(),
    outcome: 'capability_gap',
    workflows: [],
    needs: [
      {
        capability: 'table.parse.csv',
        terms: ['csv'],
        status: 'available',
        note: '',
        plugins: [
          {
            ref: 'mock.csv_parse@1.0.0', plugin_id: 'mock.csv_parse', version: '1.0.0', name: 'Mock · CSV parser', capabilities: ['table.parse.csv'],
            matched: ['table.parse.csv'], exact: true, score: 1, lifecycle: 'active', execution_mode: 'worker', side_effect: 'none', permissions: [], ai_usage: 'none',
          },
        ],
      },
      { capability: 'text.sentiment', terms: ['sentiment'], status: 'missing', note: 'Mock: no active plugin offers this', plugins: [] },
    ],
    gaps: [
      {
        key: 'text_sentiment',
        capability: 'text.sentiment',
        title: 'Mock · Text sentiment',
        description: 'Mock: score each review as positive, neutral or negative.',
        terms: ['sentiment'],
        reason: 'Mock: no active plugin has the capability text.sentiment',
        input_hint: { type: 'object', properties: { rows: { type: 'array' } } },
        output_hint: { type: 'object', properties: { rows: { type: 'array' } } },
        generation_allowed: true,
        refusal: null,
      },
    ],
    params: known,
    missing_params: [],
    ambiguities: [{ kind: 'parameter', message: 'Mock: which column holds the review text?', options: ['review', 'comment'] }],
    permissions: [],
    unmatched_terms: ['weekly'],
    ai: {
      needed: true,
      reasons: ['missing_capability'],
      allowed: aiMode === 'allowed',
      blocked_by: aiMode === 'allowed' ? null : 'request_ai_off',
      explanation: aiMode === 'allowed' ? 'Mock: a plugin must be generated; AI is allowed for this request.' : 'Mock: a plugin must be generated, but AI is off for this request.',
    },
    explanation: ['Mock: table.parse.csv is covered by mock.csv_parse.', 'Mock: text.sentiment has no active plugin.'],
  }
}

const usageOf = (list: BuilderAiCall[]): BuilderAiUsageSummary => {
  const ran = list.filter((c) => c.result !== 'blocked')
  const tokens = (f: (c: BuilderAiCall) => number | null) => (ran.some((c) => f(c) == null) ? null : ran.reduce((s, c) => s + (f(c) ?? 0), 0))
  const unknownCost = ran.filter((c) => c.cost_usd == null).length
  return {
    calls: ran.length,
    blocked: list.length - ran.length,
    input_tokens: tokens((c) => c.input_tokens),
    output_tokens: tokens((c) => c.output_tokens),
    cost_usd: unknownCost ? null : ran.reduce((s, c) => s + Number(c.cost_usd), 0).toFixed(4),
    unknown_cost_calls: unknownCost,
    by_purpose: Object.fromEntries([...new Set(list.map((c) => c.purpose))].map((p) => [p, list.filter((c) => c.purpose === p).length])),
  }
}

function refresh(r: BuilderRequirement): BuilderRequirement {
  const mine = calls.filter((c) => [...proposals.values()].some((p) => p.requirement_id === r.id && p.id === c.workflow_proposal_id) || [...plugins.values()].some((p) => p.requirement_id === r.id && p.id === c.plugin_proposal_id))
  return {
    ...r,
    proposals: [...proposals.values()].filter((p) => p.requirement_id === r.id).map((p) => ({ id: p.id, revision: p.revision, origin: p.origin, status: p.status, published_workflow_id: p.published_workflow_id, published_version: p.published_version, created_at: p.created_at })),
    plugin_proposals: [...plugins.values()].filter((p) => p.requirement_id === r.id).map((p) => ({ id: p.id, gap_key: p.gap_key, revision: p.revision, plugin_id: p.spec.plugin_id, stage: p.stage, created_at: p.created_at })),
    ai_usage: usageOf(mine),
  }
}

export async function mockCreateRequirement(body: BuilderRequirementIn): Promise<BuilderRequirement> {
  await mockDelay(250)
  const params = body.params ?? {}
  const resolution = resolve(body.text, params, body.ai_mode ?? 'off')
  const r: BuilderRequirement = {
    id: id(), text: body.text, ai_mode: body.ai_mode ?? 'off', outcome: resolution.outcome, requirement_key: resolution.requirement_key, created_at: now(),
    params, correlation_id: id(), resolution, proposals: [], plugin_proposals: [],
    ai_usage: { calls: 0, blocked: 0, input_tokens: 0, output_tokens: 0, cost_usd: '0', unknown_cost_calls: 0, by_purpose: {} }, created: true,
  }
  requirements.set(r.id, r)
  return out(refresh(r))
}

export async function mockRequirements(q?: BuilderRequirementsQuery): Promise<BuilderRequirementsPage> {
  await mockDelay(120)
  const all = [...requirements.values()].reverse()
  const limit = q?.limit ?? 50
  const offset = q?.offset ?? 0
  return { items: all.slice(offset, offset + limit).map(({ id, text, ai_mode, outcome, requirement_key, created_at }) => ({ id, text, ai_mode, outcome, requirement_key, created_at })), total: all.length, limit, offset }
}

export async function mockRequirement(rid: string): Promise<BuilderRequirement> {
  await mockDelay(120)
  const r = requirements.get(rid)
  if (!r) throw notFound()
  return out(refresh(r))
}

export async function mockCapabilities(q: string): Promise<BuilderCapabilitySearch> {
  await mockDelay(150)
  return { resolution: resolve(q, {}, 'off') }
}

function definitionFor(gap: boolean) {
  const steps = gap
    ? [
        { key: 'load', name: 'Mock · Load reviews CSV', plugin: 'mock.csv_parse@1.0.0', config: { delimiter: ',' } },
        { key: 'sentiment', name: 'Mock · Score sentiment', plugin: 'gen.text_sentiment@0.1.0', depends_on: ['load'], config: { column: 'review' } },
        { key: 'count', name: 'Mock · Count rows', plugin: 'mock.stats_rank@1.2.0', depends_on: ['load'], config: {} },
        { key: 'report', name: 'Mock · Weekly report', plugin: 'mock.report_md@1.0.0', depends_on: ['sentiment', 'count'], config: { title: 'Mock · Weekly review tone' } },
      ]
    : [
        { key: 'fetch', name: 'Mock · Read product list', plugin: 'mock.table_join@1.0.0', config: {} },
        { key: 'rank', name: 'Mock · Rank by price and rating', plugin: 'mock.stats_rank@1.2.0', depends_on: ['fetch'], config: { by: 'rating' } },
      ]
  return { schema_version: 2, id: gap ? 'mock.review_tone' : 'mock.products_compare', title: gap ? 'Mock · Review tone' : 'Mock · Compare products', steps }
}

function compileOf(def: ReturnType<typeof definitionFor>, gap: boolean): CompileReport {
  const levels = gap ? [['load'], ['sentiment', 'count'], ['report']] : [['fetch'], ['rank']]
  return {
    ok: true,
    problems: gap ? [{ code: 'plugin_draft', message: 'Mock: gen.text_sentiment@0.1.0 is not active yet', step: 'sentiment' }] : [],
    definition_sha256: hex(),
    plan_sha256: hex(),
    levels,
    plugins: def.steps.map((s) => s.plugin),
    permissions: [],
    side_effects: Object.fromEntries(def.steps.map((s) => [s.key, 'none'])),
    python_only: true,
    blocked_steps: gap ? ['sentiment'] : [],
  }
}

function graphOf(def: { steps: { key: string; name: string; plugin: string; depends_on?: string[] }[] }, report: CompileReport) {
  const level = new Map((report.levels ?? []).flatMap((l, i) => l.map((k) => [k, i] as const)))
  const nodes = def.steps.map((s, i) => ({
    key: s.key, name: s.name, plugin: s.plugin, level: level.get(s.key) ?? i, depends_on: s.depends_on ?? [], has_condition: false, foreach: false,
    blocked: (report.blocked_steps ?? []).includes(s.key),
  }))
  return { nodes, edges: nodes.flatMap((n) => n.depends_on.map((d) => ({ from: d, to: n.key }))) }
}

export async function mockCreateProposal(rid: string, body: BuilderProposalCreateIn): Promise<BuilderProposal> {
  await mockDelay(300)
  const r = requirements.get(rid)
  if (!r) throw notFound()
  if (body.mode === 'ai' && r.ai_mode !== 'allowed') throw new ApiError(409, 'AI was not used for this step. Aureon: Mock: no model call: request_ai_off', 'ai_refused')
  const gap = r.resolution.outcome === 'capability_gap'
  const def = definitionFor(gap)
  const report = compileOf(def, gap)
  const reuse = body.mode === 'reuse'
  const p: BuilderProposal = {
    id: id(), requirement_id: rid, revision: [...proposals.values()].filter((x) => x.requirement_id === rid).length + 1, parent_id: null,
    origin: body.mode, status: gap ? 'blocked' : 'valid', definition: def, definition_sha256: report.definition_sha256 ?? '', compile: report, ...graphOf(def, report),
    reused_workflow_id: reuse ? 'mock.products_compare' : null, reused_version: reuse ? 3 : null, approval_request_id: null, approval_status: null,
    published_workflow_id: null, published_version: null, note: null, ai_calls: [], created_at: now(), created: true,
  }
  proposals.set(p.id, p)
  return out(p)
}

export async function mockProposal(pid: string): Promise<BuilderProposal> {
  await mockDelay(120)
  const p = proposals.get(pid)
  if (!p) throw notFound()
  return out(p)
}

export async function mockRevise(pid: string, body: BuilderProposalRevisionIn): Promise<BuilderProposal> {
  await mockDelay(250)
  const base = proposals.get(pid)
  if (!base) throw notFound()
  const def = structuredClone(base.definition) as ReturnType<typeof definitionFor>
  for (const op of ((body.patch?.set ?? []) as { step: string; path: string; value: unknown }[])) {
    const s = def.steps.find((x) => x.key === op.step)
    const k = op.path.replace(/^config\./, '')
    if (s) (s.config as Record<string, unknown>)[k] = op.value
  }
  base.status = 'superseded'
  const p: BuilderProposal = { ...base, id: id(), revision: base.revision + 1, parent_id: base.id, origin: 'edit', status: base.compile.blocked_steps?.length ? 'blocked' : 'valid', definition: def, note: body.note ?? 'user edit', created_at: now() }
  proposals.set(p.id, p)
  return out(p)
}

export async function mockSubmit(pid: string): Promise<BuilderSubmit> {
  await mockDelay(250)
  const p = proposals.get(pid)
  if (!p) throw notFound()
  if (p.status !== 'valid') throw new ApiError(409, 'Only a valid proposal can be submitted for approval.', 'proposal_not_submittable')
  p.status = 'submitted'
  p.approval_request_id = id()
  p.approval_status = 'pending'
  return { proposal_id: p.id, status: p.status, approval_request_id: p.approval_request_id, approval_status: 'pending', workflow_id_to_publish: 'mock.builder_' + p.id.slice(0, 8) }
}

export async function mockSpec(rid: string, gapKey: string, overrides: Record<string, unknown>): Promise<BuilderPluginProposal> {
  await mockDelay(250)
  const r = requirements.get(rid)
  const gap = r?.resolution.gaps?.find((g) => g.key === gapKey)
  if (!r || !gap) throw notFound()
  const p: BuilderPluginProposal = {
    id: id(), requirement_id: rid, gap_key: gapKey, revision: 1, stage: 'spec_ready', error_code: null,
    spec: {
      gap_key: gapKey, plugin_id: 'gen.text_sentiment', version: '0.1.0', name: 'Mock · Text sentiment',
      description: typeof overrides.description === 'string' ? overrides.description : gap.description,
      category: 'text', capabilities: ['text.sentiment'],
      input_schema: { type: 'object', properties: { rows: { type: 'array', items: { type: 'object' } } }, required: ['rows'] },
      output_schema: { type: 'object', properties: { rows: { type: 'array' } }, required: ['rows'] },
      config_schema: { type: 'object', properties: { column: { type: 'string' } }, additionalProperties: false },
      permissions: [], side_effect: 'none', network: 'none', filesystem: 'none',
      limits: { timeout_seconds: 30, memory_mb: 128, cpu_seconds: 10, max_input_bytes: 1_000_000, max_output_bytes: 1_000_000 },
      acceptance_criteria: ['Mock: every row gets a label in {positive, neutral, negative}', 'Mock: empty text is labelled neutral'],
      examples: [{ name: 'happy_review', input: { rows: [{ review: 'Great value' }] }, config: { column: 'review' }, expect: { rows: [{ review: 'Great value', sentiment: 'positive' }] }, expect_error: null }],
      searched: ['text.sentiment', 'text.classify'], composition_considered: 'Mock: no active text plugins to compose.', rationale: 'Mock: the requirement asks for review tone.',
    },
    spec_sha256: hex(), files: null, manifest: null, bundle_sha256: null, bundle_bytes: null, provenance: null, static_report: null, static_report_verified: null,
    registry_plugin_id: null, registry_version: null, registry_lifecycle: null, sandbox,
    blocked_reasons: ['generated code is never executed outside approved gVisor isolation', `sandbox unavailable: ${sandbox.reason}`], ai_calls: [], created_at: now(), created: true,
  }
  plugins.set(p.id, p)
  return out(p)
}

export async function mockPluginProposal(ppid: string): Promise<BuilderPluginProposal> {
  await mockDelay(120)
  const p = plugins.get(ppid)
  if (!p) throw notFound()
  return out(p)
}

const SOURCE = `"""Mock generated plugin: shown read-only, never executed."""


def run(inputs, config):
    column = config.get("column", "review")
    out = []
    for row in inputs["rows"]:
        text = str(row.get(column, "")).lower()
        label = "positive" if "great" in text else "neutral"
        out.append({**row, "sentiment": label})
    return {"rows": out}
`
const TESTS = `from plugin import run


def test_happy_review():
    assert run({"rows": [{"review": "Great value"}]}, {})["rows"][0]["sentiment"] == "positive"
`

export async function mockGenerate(ppid: string): Promise<BuilderPluginProposal> {
  await mockDelay(400)
  const p = plugins.get(ppid)
  if (!p) throw notFound()
  const r = requirements.get(p.requirement_id)
  if (r?.ai_mode !== 'allowed') throw new ApiError(409, 'AI was not used for this step. Aureon: Mock: no generation: request_ai_off', 'ai_refused')
  const mk = (attempt: number, ok: boolean): BuilderAiCall => ({
    id: callSeq++, at: now(), purpose: 'capability_generation', reason: 'missing_capability', provider: 'mock-provider', model_requested: 'mock-model',
    model_actual: ok ? 'mock-model' : null, attempt, retry_count: attempt - 1, result: ok ? 'ok' : 'invalid_output', error_code: ok ? null : 'json_invalid',
    duration_ms: ok ? 8400 : null, input_tokens: ok ? 2310 : null, output_tokens: ok ? 1022 : null, cost_usd: ok ? '0.0214' : null, usage_id: ok ? 9001 : null,
    workflow_proposal_id: null, plugin_proposal_id: p.id,
  })
  const made = [mk(1, false), mk(2, true)]
  calls.push(...made)
  const checks: StaticReport['checks'] = ['manifest', 'syntax', 'ast_policy', 'imports', 'dependencies', 'schemas', 'secrets', 'permissions', 'resources', 'integrity', 'tests_spec', 'workflow_compile'].map((name) => ({ name, status: 'pass', problems: [], detail: {} }))
  p.stage = 'static_passed'
  p.files = { 'plugin.py': SOURCE, 'tests/test_plugin.py': TESTS, 'README.md': '# Mock · Text sentiment\n\nMock generated package.\n' }
  p.manifest = { id: p.spec.plugin_id, version: p.spec.version, trust: 'untrusted', creation_method: 'ai_generated', ai_usage: 'none', execution_mode: 'sandbox', network: 'none', filesystem: 'none', permissions: [], side_effect: 'none', dependencies: [] }
  p.bundle_sha256 = hex()
  p.bundle_bytes = 2841
  p.provenance = { generator_version: '1', provider: 'mock-provider', model_actual: 'mock-model', attempts: 2, input_tokens: 2310, output_tokens: 1022, cost_usd: null }
  p.static_report = { version: '1', bundle_sha256: p.bundle_sha256, checks, passed: true, executable_tests: 'blocked', executable_tests_reason: 'sandbox_unavailable', digest: hex() }
  p.static_report_verified = true
  p.blocked_reasons = [...p.blocked_reasons, 'executable tests: blocked (sandbox_unavailable)', 'not registered: an admin registers it as a registry draft']
  p.ai_calls = made
  return out(p)
}

export async function mockRegister(ppid: string): Promise<BuilderPluginProposal> {
  await mockDelay(250)
  const p = plugins.get(ppid)
  if (!p) throw notFound()
  p.stage = 'sandbox_validation_pending'
  p.registry_plugin_id = p.spec.plugin_id
  p.registry_version = p.spec.version
  p.registry_lifecycle = 'draft'
  p.blocked_reasons = [...p.blocked_reasons.filter((x) => !x.startsWith('not registered')), 'registry draft: sandbox validation pending; activation blocked']
  return out(p)
}

export async function mockUsage(): Promise<BuilderUsage> {
  await mockDelay(150)
  return {
    creation: usageOf(calls),
    execution: { calls: 0, blocked: 0, input_tokens: 0, output_tokens: 0, cost_usd: '0', unknown_cost_calls: 0, by_purpose: {} },
    published_workflows: [],
    runs_counted: 0,
  }
}
