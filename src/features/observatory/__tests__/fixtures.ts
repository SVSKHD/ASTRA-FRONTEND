/** Builders for Aureon observatory shapes in tests. Ids are generated per run; nothing is a fixed sample. */
import type { RuntimeRunDetail } from '@/services/runtime.types'
import type { AiCall, AiPolicy, Analytics, Attention, Operation, RunOperations, RunSummary } from '@/services/observatory'

const now = () => new Date().toISOString()

export function runSummary(extra: Partial<RunSummary> = {}): RunSummary {
  return {
    id: crypto.randomUUID(), title: 'Run under test', status: 'running', owner_user_id: crypto.randomUUID(), workflow_id: 'wf.test',
    workflow_version: 1, correlation_id: null, steps: 2, executions: 1, ai_calls: 0, created_at: now(), finished_at: null, ...extra,
  }
}

export function aiCall(extra: Partial<AiCall> = {}): AiCall {
  return {
    id: Math.floor(Math.random() * 1e6), at: now(), provider: 'anthropic', model: 'model-requested', response_model: null, agent: 'agent', purpose: 'summarise',
    necessity: 'required', category: 'text', outcome: 'ok', input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_write_tokens: null,
    tokens_known: false, cost_usd: null, cost_known: false, latency_ms: 420, retry_count: 0, correlation_id: null, workflow_id: 'wf.test',
    workflow_version: 1, run_id: null, step_id: null, execution_id: null, ...extra,
  }
}

const totals = { calls: 0, input_tokens: 0, output_tokens: 0, tokens_unknown_calls: 0, cost_known_usd: '0', cost_unknown_calls: 0 }

export function operation(kind: Operation['kind'], explanation: string, extra: Partial<Operation> = {}): Operation {
  return {
    step: {
      id: crypto.randomUUID(), ordinal: 1, name: `step ${kind}`, action: 'act', agent_id: 'agent', status: 'succeeded', attempt: 1, max_attempts: 1,
      error_code: null, output: {}, plugin_id: null, plugin_version: null, started_at: null, finished_at: null,
    },
    kind, explanation, plugin_ai_usage: null, replaces_ai_purpose: null, executions: [], ai_calls: [], ai_totals: { ...totals }, ...extra,
  } as Operation
}

export function runOperations(ops: Operation[], extra: Partial<RunOperations> = {}): RunOperations {
  const count = (k: Operation['kind']) => ops.filter((o) => o.kind === k).length
  return {
    run: runSummary(), python_only: false, ai_switched_off: false, paused: false,
    counts: { python: count('python'), ai: count('ai'), not_run: count('not_run'), unknown: count('unknown') }, operations: ops, ...extra,
  }
}

export function attention(reason: Attention['reason'], extra: Partial<Attention> = {}): Attention {
  return { run: runSummary({ status: reason === 'failed' ? 'failed' : 'running' }), reason, approval_request_id: reason === 'awaiting_approval' ? crypto.randomUUID() : null, ...extra }
}

export function policy(extra: Partial<AiPolicy> = {}): AiPolicy {
  return { workflow_id: 'wf.test', ai_enabled: true, latest_version_python_only: false, effective_new_runs: 'ai_allowed', reason: '', changed_by: null, changed_at: null, ...extra }
}

/** Analytics where nothing could be measured: every nullable value null, every unknown counted. */
export function unmeasuredAnalytics(extra: Partial<Analytics> = {}): Analytics {
  return {
    scope: 'own', since: null, until: null,
    totals: { executions: 3, ran: 3, python_only: 1, ai_assisted: 2, failed: 0, by_status: {} },
    python_only_ratio: null, ai_dependency_ratio: null, plugins: [],
    ai_by_purpose: [{ key: 'summarise', calls: 2, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, tokens_unknown_calls: 2, cost_known_usd: '0', cost_unknown_calls: 2 }],
    ai_by_category: [], ai_calls: 2, ai_cost_known_usd: '0', ai_cost_unknown_calls: 2,
    ai_tokens: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, unknown_token_calls: 2 },
    estimated_avoided_ai_calls: { value: 4, label: 'avoided', method: 'plugins replacing a purpose × their runs' },
    failures: [], duration_p50_ms: null, duration_p95_ms: null,
    runtime: {
      by_isolation: {}, by_resource_source: {}, cancelled: 0, cpu_ms_total: null, cpu_unmeasured: 3, isolation_refused: 0, peak_memory_max_bytes: null,
      peak_memory_unmeasured: 3, policy_violation_executions: 0, queue_p50_ms: null, queue_p95_ms: null, queue_unmeasured: 3, timed_out: 0,
    },
    ...extra,
  } as Analytics
}

export function runtimeRun(id: string, extra: Partial<RuntimeRunDetail> = {}): RuntimeRunDetail {
  return {
    id, workflow_id: 'wf.test', workflow_version: 1, title: 'Run under test', status: 'running', paused: false, cancel_requested: false, engine: 'graph',
    python_only: true, created_at: now(), finished_at: null, step_counts: {}, ai_calls: 0, ai_tokens: null, budget: null, budget_used: null,
    steps: [], edges: [], correlation_id: null, ...extra,
  } as RuntimeRunDetail
}
