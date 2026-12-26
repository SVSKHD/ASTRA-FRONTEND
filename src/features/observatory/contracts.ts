/**
 * Phase 2 frontend contracts for the plugin registry, workflows and observatory: one load-state
 * shape every future view uses, and pure mappers from Aureon's responses to what a view may show.
 *
 * Rule: every value comes from a backend response. Unknown tokens or cost stay `unknown` (never
 * 0), a null ratio stays unknown, and an estimate is always labelled as one. No component here.
 */
import { ApiError } from '@/api/client'
import type {
  AiBreakdown,
  AiCall,
  AiPolicy,
  AiRecommendation,
  AiTotals,
  Analytics,
  Attention,
  Estimate,
  ExecutionSummary,
  OperationKind,
  RecommendationRule,
} from '@/services/observatory'

// --- load state -------------------------------------------------------------------------------

export type ErrorCode =
  | 'unauthenticated' // 401: session ended (the client's onUnauthorized hook also fires)
  | 'forbidden' // 403: signed in, not allowed (admin-only action)
  | 'not_found' // 404: missing, or not yours (Aureon does not reveal which)
  | 'conflict' // 409: e.g. idempotency_conflict, version_conflict, invalid lifecycle transition
  | 'invalid' // 422: the request did not validate
  | 'rate_limited' // 429
  | 'server' // 5xx
  | 'network' // no answer (offline, timeout)
  | 'not_connected' // mock adapters: there is no Aureon to ask
  | 'unknown'

export type LoadState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'empty' }
  | {
      status: 'error'
      code: ErrorCode
      message: string
      retryable: boolean
      /** HTTP status, 0 when there was no response */
      httpStatus: number
      /** Aureon's own `detail.code` when it sent one (e.g. idempotency_conflict) */
      apiCode?: string
    }
  | { status: 'ready'; data: T }

export type ErrorState = Extract<LoadState<never>, { status: 'error' }>

export const idle = (): LoadState<never> => ({ status: 'idle' })
export const loading = (): LoadState<never> => ({ status: 'loading' })

const byStatus = (s: number): { code: ErrorCode; retryable: boolean } => {
  if (s === 401) return { code: 'unauthenticated', retryable: false }
  if (s === 403) return { code: 'forbidden', retryable: false }
  if (s === 404) return { code: 'not_found', retryable: false }
  if (s === 409) return { code: 'conflict', retryable: false }
  if (s === 422) return { code: 'invalid', retryable: false }
  if (s === 429) return { code: 'rate_limited', retryable: true }
  if (s >= 500 && s <= 599) return { code: 'server', retryable: true }
  return { code: 'unknown', retryable: false }
}

const errName = (e: unknown) => (e && typeof e === 'object' && typeof (e as { name?: unknown }).name === 'string' ? (e as { name: string }).name : '')
const isAbort = (e: unknown) => errName(e) === 'AbortError'

/**
 * Any thrown value from a service call → a load state. An ApiError (from `must`) carries the
 * HTTP status and Aureon's detail.code; a cancelled request goes back to idle, not to an error.
 */
export function toErrorState(e: unknown): ErrorState | { status: 'idle' } {
  if (isAbort(e)) return { status: 'idle' }
  if (e instanceof ApiError) {
    if (e.code === 'not_connected' && e.status === 0)
      return { status: 'error', code: 'not_connected', message: e.message, retryable: false, httpStatus: 0, apiCode: e.code }
    const m = byStatus(e.status)
    return { status: 'error', ...m, message: e.message, httpStatus: e.status, ...(e.code ? { apiCode: e.code } : {}) }
  }
  if (e instanceof TypeError || errName(e) === 'TimeoutError')
    return { status: 'error', code: 'network', message: 'Aureon did not answer', retryable: true, httpStatus: 0 }
  return { status: 'error', code: 'unknown', message: e instanceof Error ? e.message : 'Something went wrong', retryable: false, httpStatus: 0 }
}

/**
 * A service answer → a load state. `null` is the mock adapters' "not connected" (never shown as
 * empty); `isEmpty` decides what counts as nothing-to-show for this response.
 */
export function toLoadState<T>(data: T | null, isEmpty: (d: T) => boolean = () => false): LoadState<T> {
  if (data === null) return { status: 'error', code: 'not_connected', message: 'Not connected to Aureon', retryable: false, httpStatus: 0 }
  return isEmpty(data) ? { status: 'empty' } : { status: 'ready', data }
}

/** For paged lists and arrays: empty when there are no items on this page. */
export const isEmptyList = (d: { items: unknown[] } | unknown[]) => (Array.isArray(d) ? d.length === 0 : d.items.length === 0)

/** Analytics is empty when Aureon recorded no execution and no AI call in the scope. */
export const isEmptyAnalytics = (a: Analytics) => a.totals.executions === 0 && a.ai_calls === 0

/** The route is not on this Aureon yet (the service's `needs_update`): say "needs a server update". */
export const needsUpdate = (s: LoadState<unknown>) => s.status === 'error' && s.apiCode === 'needs_update'
/** Mock mode, or an account without Aureon. */
export const notConnected = (s: LoadState<unknown>) => s.status === 'error' && s.code === 'not_connected'

/** Run a service call into a load state (the caller sets `loading` first if it wants to show it). */
export async function load<T>(call: () => Promise<T | null>, isEmpty?: (d: T) => boolean): Promise<LoadState<T>> {
  try {
    return toLoadState(await call(), isEmpty)
  } catch (e) {
    return toErrorState(e)
  }
}

// --- execution kind ---------------------------------------------------------------------------

export type ExecutionKind = 'python-only' | 'ai-assisted' | 'unknown'

/**
 * From Aureon's `python_only` only: true → python-only, false → AI-assisted, null (not recorded,
 * e.g. the execution never ran) → unknown. The client never infers it from other fields.
 */
export function executionKind(x: Pick<ExecutionSummary, 'python_only'>): { kind: ExecutionKind; label: string } {
  if (x.python_only === true) return { kind: 'python-only', label: 'Python only' }
  if (x.python_only === false) return { kind: 'ai-assisted', label: 'AI-assisted' }
  return { kind: 'unknown', label: 'Not recorded' }
}

// --- AI attribution ---------------------------------------------------------------------------

/** A value Aureon knows, knows for some calls only, or does not know. Unknown is never 0. */
export type Measured<T> =
  | { state: 'known'; value: T }
  | { state: 'partial'; knownValue: T; unknownCalls: number }
  | { state: 'unknown' }

export interface TokenCount {
  input: number
  output: number
}

export interface AiCallAttribution {
  tokens: Measured<TokenCount>
  /** USD as Aureon's decimal string; not parsed to a float */
  costUsd: Measured<string>
}

/** One AI call: tokens only when `tokens_known`, cost only when `cost_known` and a cost is present. */
export function aiCallAttribution(c: Pick<AiCall, 'tokens_known' | 'input_tokens' | 'output_tokens' | 'cost_known' | 'cost_usd'>): AiCallAttribution {
  return {
    // Aureon sends null token counts when they are unknown; `tokens_known` is the authority.
    tokens:
      c.tokens_known && c.input_tokens != null && c.output_tokens != null
        ? { state: 'known', value: { input: c.input_tokens, output: c.output_tokens } }
        : { state: 'unknown' },
    costUsd: c.cost_known && c.cost_usd != null ? { state: 'known', value: c.cost_usd } : { state: 'unknown' },
  }
}

const measured = <T>(value: T, calls: number, unknownCalls: number): Measured<T> => {
  if (calls > 0 && unknownCalls >= calls) return { state: 'unknown' }
  if (unknownCalls > 0) return { state: 'partial', knownValue: value, unknownCalls }
  return { state: 'known', value }
}

export interface AiTotalsAttribution extends AiCallAttribution {
  calls: number
}

/** Totals (run, trace or a breakdown row): known sums plus how many calls Aureon could not measure. */
export function aiTotalsAttribution(t: Pick<AiTotals | AiBreakdown, 'calls' | 'input_tokens' | 'output_tokens' | 'tokens_unknown_calls' | 'cost_known_usd' | 'cost_unknown_calls'>): AiTotalsAttribution {
  return {
    calls: t.calls,
    tokens: measured({ input: t.input_tokens, output: t.output_tokens }, t.calls, t.tokens_unknown_calls),
    costUsd: measured(t.cost_known_usd, t.calls, t.cost_unknown_calls),
  }
}

/** Analytics token totals: Aureon sums known rows only and counts the unknown ones separately. */
export function analyticsTokens(a: Pick<Analytics, 'ai_calls' | 'ai_tokens'>): Measured<TokenCount> {
  return measured({ input: a.ai_tokens.input_tokens, output: a.ai_tokens.output_tokens }, a.ai_calls, a.ai_tokens.unknown_token_calls)
}

/** Analytics cost: the known sum plus how many calls had an unknown cost. */
export function analyticsCost(a: Pick<Analytics, 'ai_calls' | 'ai_cost_known_usd' | 'ai_cost_unknown_calls'>): Measured<string> {
  return measured(a.ai_cost_known_usd, a.ai_calls, a.ai_cost_unknown_calls)
}

/** Text for a measured cost: "$0.42", "at least $0.42 (3 calls unknown)", "unknown". */
export function costText(m: Measured<string>): string {
  if (m.state === 'unknown') return 'unknown'
  if (m.state === 'partial') return `at least $${m.knownValue} (${m.unknownCalls} ${m.unknownCalls === 1 ? 'call' : 'calls'} unknown)`
  return `$${m.value}`
}

/** A ratio Aureon may not be able to compute (no executions ran): null stays unknown. */
export function ratioText(r: number | null | undefined): string {
  return r == null ? 'unknown' : `${Math.round(r * 1000) / 10}%`
}

// --- estimates --------------------------------------------------------------------------------

export interface EstimateView {
  value: number
  /** always 'estimate': never shown as a measured count */
  kind: 'estimate'
  /** e.g. "≈ 12 avoided AI calls (estimate)" */
  text: string
  /** Aureon's description of how it was estimated, shown alongside */
  method: string
}

/** `estimated_avoided_ai_calls` → a label that always says it is an estimate and how it was made. */
export function estimateView(e: Estimate, noun = 'avoided AI calls'): EstimateView {
  return { value: e.value, kind: 'estimate', text: `≈ ${e.value} ${noun} (estimate)`, method: e.method }
}

/** Text for measured tokens: "1,200 in · 300 out", "at least … (2 calls unknown)", "unknown". */
export function tokensText(m: Measured<TokenCount>): string {
  const t = (v: TokenCount) => `${v.input.toLocaleString('en-US')} in · ${v.output.toLocaleString('en-US')} out`
  if (m.state === 'unknown') return 'unknown'
  if (m.state === 'partial') return `at least ${t(m.knownValue)} (${m.unknownCalls} ${m.unknownCalls === 1 ? 'call' : 'calls'} unknown)`
  return t(m.value)
}

// --- Phase 5: operations, attention, recommendations, AI policy --------------------------------

export interface OperationKindView {
  kind: OperationKind
  label: string
  icon: string
  /** a CSS colour variable */
  color: string
}

const OP_KIND: Record<OperationKind, Omit<OperationKindView, 'kind'>> = {
  python: { label: 'Python', icon: 'code', color: 'var(--ok)' },
  ai: { label: 'AI', icon: 'auto_awesome', color: 'var(--accent)' },
  not_run: { label: 'Not run', icon: 'block', color: 'var(--text3)' },
  unknown: { label: 'Not recorded', icon: 'help', color: 'var(--warn)' },
}

/** Aureon's operation kind → badge. Only Aureon's `kind` decides; an unexpected value reads "Not recorded". */
export function operationKind(kind: string): OperationKindView {
  const k = (kind in OP_KIND ? kind : 'unknown') as OperationKind
  return { kind: k, ...OP_KIND[k] }
}

/** The model an AI call asked for and the one that answered (null = the provider did not say). */
export function aiCallModel(c: Pick<AiCall, 'model' | 'response_model'>): { requested: string; actual: string; differs: boolean } {
  const actual = c.response_model ?? 'not reported'
  return { requested: c.model, actual, differs: c.response_model != null && c.response_model !== c.model }
}

export type AttentionAction = 'approvals' | 'open' | 'wait'
export interface AttentionView {
  label: string
  icon: string
  /** approvals: open the approval inbox (admins); open: open the run here; wait: an admin must act */
  action: AttentionAction
  actionLabel: string
}

/** Why a run needs attention and what this person can do about it. */
export function attentionView(a: Pick<Attention, 'reason'>, isAdmin: boolean): AttentionView {
  if (a.reason === 'awaiting_approval')
    return isAdmin
      ? { label: 'Awaiting approval', icon: 'approval', action: 'approvals', actionLabel: 'Open approvals' }
      : { label: 'Awaiting an admin’s approval', icon: 'approval', action: 'wait', actionLabel: 'Open run' }
  if (a.reason === 'paused') return { label: 'Paused', icon: 'pause_circle', action: 'open', actionLabel: 'Open run' }
  return { label: 'Failed', icon: 'error', action: 'open', actionLabel: 'Open run' }
}

export const RULE_LABELS: Record<RecommendationRule, string> = {
  plugin_replaces_purpose: 'A plugin does this without AI',
  replaceable_calls: 'Replaceable AI calls',
  unused_ai_allowance: 'AI allowed but not used',
}
/** A recommendation's evidence cost: the known sum plus how many of its calls had an unknown cost. */
export function recommendationCost(r: Pick<AiRecommendation, 'ai_calls' | 'cost_known_usd' | 'cost_unknown_calls'>): Measured<string> {
  return measured(r.cost_known_usd, r.ai_calls, r.cost_unknown_calls)
}
export const ruleLabel = (r: string) => RULE_LABELS[r as RecommendationRule] ?? r

/** What the AI switch means for new runs, in Aureon's terms (never inferred). */
export function policyEffectText(p: Pick<AiPolicy, 'effective_new_runs' | 'ai_enabled' | 'latest_version_python_only'>): string {
  if (p.effective_new_runs === 'python_only')
    return p.ai_enabled ? 'New runs are Python-only: the latest version of this workflow uses no AI.' : 'New runs are Python-only: AI is switched off for this workflow.'
  if (p.effective_new_runs === 'ai_allowed') return 'New runs may use AI, as the workflow version allows.'
  return 'Aureon can’t tell yet whether new runs may use AI (no version recorded).'
}

/** The confirm text for the AI switch: what it changes and what it never changes. */
export function policyConfirmText(enable: boolean): string {
  return enable
    ? 'New runs go back to what the workflow version allows. A Python-only version stays Python-only: this never allows more AI than the version does. Runs that already exist keep their setting.'
    : 'New runs of this workflow will be Python-only: AI plugins are refused and model calls are blocked. Runs that already exist keep their setting; pause or cancel them in Runtime if needed.'
}
