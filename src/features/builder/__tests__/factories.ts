/**
 * Test-only builders for Aureon builder answers. Ids are generated per run; every value a test
 * depends on is passed in explicitly.
 */
import type { BuilderAiCall, BuilderPluginProposal, BuilderProposal, BuilderRequirement, BuilderStatus, Resolution } from '@/services/builder.types'

const at = () => new Date(1_800_000_000_000).toISOString()

export function resolution(extra: Partial<Resolution> = {}): Resolution {
  return {
    resolver_version: '1', requirement_key: 'k' + crypto.randomUUID().slice(0, 6), outcome: 'compose', workflows: [], needs: [], gaps: [], params: [],
    missing_params: [], ambiguities: [], permissions: [], unmatched_terms: [], explanation: [],
    ai: { needed: false, reasons: [], allowed: false, blocked_by: null, explanation: '' }, ...extra,
  }
}
export function requirement(extra: Partial<BuilderRequirement> = {}): BuilderRequirement {
  const res = extra.resolution ?? resolution()
  return {
    id: crypto.randomUUID(), text: 'Requirement under test', ai_mode: 'off', outcome: res.outcome, requirement_key: res.requirement_key, created_at: at(),
    params: {}, correlation_id: crypto.randomUUID(), resolution: res, proposals: [], plugin_proposals: [],
    ai_usage: { calls: 0, blocked: 0, input_tokens: null, output_tokens: null, cost_usd: null, unknown_cost_calls: 0, by_purpose: {} }, created: true, ...extra,
  }
}
export function proposal(extra: Partial<BuilderProposal> = {}): BuilderProposal {
  return {
    id: crypto.randomUUID(), requirement_id: crypto.randomUUID(), revision: 1, parent_id: null, origin: 'compose', status: 'valid',
    definition: { schema_version: 2, id: 'wf.test', title: 'Proposal under test', steps: [{ key: 'a', name: 'A', plugin: 'p.a@1.0.0', config: { k: 1 } }, { key: 'b', name: 'B', plugin: 'p.b@1.0.0', depends_on: ['a'], config: {} }] },
    definition_sha256: 'd' + crypto.randomUUID().slice(0, 6),
    compile: { ok: true, problems: [], definition_sha256: null, plan_sha256: null, levels: [['a'], ['b']], plugins: [], permissions: [], side_effects: { a: 'none', b: 'none' }, python_only: true, blocked_steps: [] },
    nodes: [
      { key: 'a', name: 'A', plugin: 'p.a@1.0.0', level: 0, depends_on: [], has_condition: false, foreach: false, blocked: false },
      { key: 'b', name: 'B', plugin: 'p.b@1.0.0', level: 1, depends_on: ['a'], has_condition: false, foreach: false, blocked: false },
    ],
    edges: [{ from: 'a', to: 'b' }],
    reused_workflow_id: null, reused_version: null, approval_request_id: null, approval_status: null, published_workflow_id: null, published_version: null,
    note: null, ai_calls: [], created_at: at(), created: true, ...extra,
  }
}
export function call(extra: Partial<BuilderAiCall> = {}): BuilderAiCall {
  return {
    id: Math.floor(Math.random() * 1e6), at: at(), purpose: 'workflow_generation', reason: 'novel_composition', provider: null, model_requested: null, model_actual: null,
    attempt: 1, retry_count: null, result: 'ok', error_code: null, duration_ms: null, input_tokens: null, output_tokens: null, cost_usd: null, usage_id: null,
    workflow_proposal_id: null, plugin_proposal_id: null, ...extra,
  }
}
export function plugin(extra: Partial<BuilderPluginProposal> = {}): BuilderPluginProposal {
  return {
    id: crypto.randomUUID(), requirement_id: crypto.randomUUID(), gap_key: 'text_x', revision: 1, stage: 'spec_ready', error_code: null,
    spec: {
      gap_key: 'text_x', plugin_id: 'gen.text_x', version: '0.1.0', name: 'Text X', description: 'Does X', category: 'text', capabilities: ['text.x'],
      input_schema: {}, output_schema: {}, config_schema: {}, permissions: [], side_effect: 'none', network: 'none', filesystem: 'none',
      limits: { timeout_seconds: 30, memory_mb: 128, cpu_seconds: 10, max_input_bytes: 1_000_000, max_output_bytes: 1_000_000 },
      acceptance_criteria: ['criterion one'], examples: [{ name: 'one', input: {}, config: {}, expect: {}, expect_error: null }], searched: [], composition_considered: '', rationale: 'because',
    },
    spec_sha256: 's', files: null, manifest: null, bundle_sha256: null, bundle_bytes: null, provenance: null, static_report: null, static_report_verified: null,
    registry_plugin_id: null, registry_version: null, registry_lifecycle: null, sandbox: { available: false, reason: 'no runsc isolation', required_isolation: 'runsc' },
    blocked_reasons: ['generated code is never executed outside approved gVisor isolation'], ai_calls: [], created_at: at(), created: true, ...extra,
  }
}
export function status(extra: Partial<BuilderStatus> = {}): BuilderStatus {
  return {
    enabled: true, ai_enabled: true, ai_block: null, ai_model: null, budget_usd: '5', budget_spent_usd: null,
    sandbox: { available: false, reason: 'no runsc isolation', required_isolation: 'runsc' }, generated_execution: 'blocked', max_attempts: 2, ...extra,
  }
}
