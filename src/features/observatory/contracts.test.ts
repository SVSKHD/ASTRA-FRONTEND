import { ApiError } from '@/api/client'
import type { Analytics } from '@/services/observatory'
import {
  aiCallAttribution,
  aiTotalsAttribution,
  analyticsCost,
  analyticsTokens,
  costText,
  estimateView,
  executionKind,
  isEmptyAnalytics,
  isEmptyList,
  load,
  ratioText,
  toErrorState,
  toLoadState,
} from './contracts'

const call = (o: Partial<Parameters<typeof aiCallAttribution>[0]>) => ({ tokens_known: true, input_tokens: 0, output_tokens: 0, cost_known: true, cost_usd: null, ...o })
const totals = (o: Partial<Parameters<typeof aiTotalsAttribution>[0]>) => ({
  calls: 0, input_tokens: 0, output_tokens: 0, tokens_unknown_calls: 0, cost_known_usd: '0', cost_unknown_calls: 0, ...o,
})

describe('execution kind (from python_only only)', () => {
  it('true / false / null', () => {
    expect(executionKind({ python_only: true })).toEqual({ kind: 'python-only', label: 'Python only' })
    expect(executionKind({ python_only: false })).toEqual({ kind: 'ai-assisted', label: 'AI-assisted' })
    expect(executionKind({ python_only: null })).toEqual({ kind: 'unknown', label: 'Not recorded' })
  })
})

describe('AI attribution: unknown stays unknown', () => {
  it('a call with unknown tokens and cost is unknown, not 0', () => {
    const a = aiCallAttribution(call({ tokens_known: false, cost_known: false, input_tokens: 0, output_tokens: 0, cost_usd: null }))
    expect(a.tokens).toEqual({ state: 'unknown' })
    expect(a.costUsd).toEqual({ state: 'unknown' })
    expect(costText(a.costUsd)).toBe('unknown')
  })
  it('cost_known without a cost value is still unknown', () => {
    expect(aiCallAttribution(call({ cost_known: true, cost_usd: null })).costUsd).toEqual({ state: 'unknown' })
  })
  it('known values pass through unchanged (decimal string kept)', () => {
    const a = aiCallAttribution(call({ input_tokens: 120, output_tokens: 30, cost_usd: '0.0042' }))
    expect(a.tokens).toEqual({ state: 'known', value: { input: 120, output: 30 } })
    expect(a.costUsd).toEqual({ state: 'known', value: '0.0042' })
    expect(costText(a.costUsd)).toBe('$0.0042')
  })
  it('totals: all unknown → unknown; some unknown → partial (a lower bound); none → known', () => {
    expect(aiTotalsAttribution(totals({ calls: 2, tokens_unknown_calls: 2, cost_unknown_calls: 2 }))).toMatchObject({ tokens: { state: 'unknown' }, costUsd: { state: 'unknown' } })
    const p = aiTotalsAttribution(totals({ calls: 3, input_tokens: 10, output_tokens: 5, tokens_unknown_calls: 1, cost_known_usd: '0.10', cost_unknown_calls: 1 }))
    expect(p.tokens).toEqual({ state: 'partial', knownValue: { input: 10, output: 5 }, unknownCalls: 1 })
    expect(costText(p.costUsd)).toBe('at least $0.10 (1 call unknown)')
    expect(aiTotalsAttribution(totals({ calls: 0 }))).toMatchObject({ calls: 0, tokens: { state: 'known' }, costUsd: { state: 'known', value: '0' } })
  })
  it('analytics cost uses the same rule', () => {
    expect(analyticsCost({ ai_calls: 4, ai_cost_known_usd: '0', ai_cost_unknown_calls: 4 })).toEqual({ state: 'unknown' })
    expect(analyticsCost({ ai_calls: 4, ai_cost_known_usd: '1.5', ai_cost_unknown_calls: 2 })).toEqual({ state: 'partial', knownValue: '1.5', unknownCalls: 2 })
  })
  it('analytics tokens stay unknown or partial, never 0', () => {
    const tok = (input: number, output: number, unknown_token_calls: number) => ({ input_tokens: input, output_tokens: output, cache_read_tokens: 0, cache_write_tokens: 0, unknown_token_calls })
    expect(analyticsTokens({ ai_calls: 2, ai_tokens: tok(0, 0, 2) })).toEqual({ state: 'unknown' })
    expect(analyticsTokens({ ai_calls: 3, ai_tokens: tok(10, 4, 1) })).toEqual({ state: 'partial', knownValue: { input: 10, output: 4 }, unknownCalls: 1 })
    expect(analyticsTokens({ ai_calls: 0, ai_tokens: tok(0, 0, 0) })).toEqual({ state: 'known', value: { input: 0, output: 0 } })
  })
  it('a call whose counts are null is unknown even if flagged known', () => {
    expect(aiCallAttribution({ tokens_known: true, input_tokens: null, output_tokens: 5, cost_known: false, cost_usd: null }).tokens).toEqual({ state: 'unknown' })
  })
  it('a null ratio is unknown, not 0%', () => {
    expect(ratioText(null)).toBe('unknown')
    expect(ratioText(0)).toBe('0%')
    expect(ratioText(0.255)).toBe('25.5%')
  })
})

describe('estimates are always labelled', () => {
  it('keeps value and method; text says estimate', () => {
    const v = estimateView({ value: 7, label: 'estimate', method: 'per succeeded python-only execution' })
    expect(v).toEqual({ value: 7, kind: 'estimate', text: '≈ 7 avoided AI calls (estimate)', method: 'per succeeded python-only execution' })
    expect(estimateView({ value: 0, label: 'estimate', method: 'm' }).text).toBe('≈ 0 avoided AI calls (estimate)')
  })
})

describe('load state', () => {
  it('null (not connected) is an error, never empty', () => {
    expect(toLoadState(null)).toMatchObject({ status: 'error', code: 'not_connected', retryable: false })
  })
  it('empty vs ready', () => {
    expect(toLoadState({ items: [], total: 0, limit: 50, offset: 0 }, isEmptyList)).toEqual({ status: 'empty' })
    expect(toLoadState([], isEmptyList)).toEqual({ status: 'empty' })
    expect(toLoadState([1], isEmptyList)).toEqual({ status: 'ready', data: [1] })
    const a = { totals: { executions: 0 }, ai_calls: 0 } as unknown as Analytics
    expect(isEmptyAnalytics(a)).toBe(true)
    expect(isEmptyAnalytics({ ...a, ai_calls: 1 })).toBe(false)
  })
  it.each([
    [401, 'unauthenticated', false],
    [403, 'forbidden', false],
    [404, 'not_found', false],
    [409, 'conflict', false],
    [422, 'invalid', false],
    [429, 'rate_limited', true],
    [500, 'server', true],
    [503, 'server', true],
  ] as const)('HTTP %i → %s (retryable %s)', (status, code, retryable) => {
    expect(toErrorState(new ApiError(status, 'msg', 'api_code'))).toEqual({ status: 'error', code, retryable, message: 'msg', httpStatus: status, apiCode: 'api_code' })
  })
  it('network failure is retryable; abort returns to idle; not_connected is its own code', () => {
    expect(toErrorState(new TypeError('Failed to fetch'))).toMatchObject({ code: 'network', retryable: true, httpStatus: 0 })
    expect(toErrorState(new DOMException('x', 'AbortError'))).toEqual({ status: 'idle' })
    expect(toErrorState(new ApiError(0, 'Not connected to Aureon', 'not_connected'))).toMatchObject({ code: 'not_connected', retryable: false })
  })
  it('load() wraps a service call', async () => {
    expect(await load(async () => [], isEmptyList)).toEqual({ status: 'empty' })
    expect(await load(async () => { throw new ApiError(403, 'admin only') })).toMatchObject({ status: 'error', code: 'forbidden' })
  })
})
