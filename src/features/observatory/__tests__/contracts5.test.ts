/** Phase 5 contract helpers: Aureon's values only, unknown stays unknown. */
import { ApiError } from '@/api/client'
import { aiCallModel, attentionView, costText, needsUpdate, notConnected, operationKind, policyEffectText, recommendationCost, ruleLabel, toErrorState, tokensText } from '../contracts'

describe('Phase 5 contracts', () => {
  it('operation kinds map to badges; anything unexpected reads "Not recorded"', () => {
    expect(['python', 'ai', 'not_run', 'unknown', 'new_kind'].map((k) => operationKind(k).label)).toEqual(['Python', 'AI', 'Not run', 'Not recorded', 'Not recorded'])
  })
  it('the answering model is "not reported" when the provider did not say, and flagged when it differs', () => {
    expect(aiCallModel({ model: 'a', response_model: null })).toEqual({ requested: 'a', actual: 'not reported', differs: false })
    expect(aiCallModel({ model: 'a', response_model: 'b' }).differs).toBe(true)
    expect(aiCallModel({ model: 'a', response_model: 'a' }).differs).toBe(false)
  })
  it('attention: only admins get the approvals inbox', () => {
    expect(attentionView({ reason: 'awaiting_approval' }, true).action).toBe('approvals')
    expect(attentionView({ reason: 'awaiting_approval' }, false).action).toBe('wait')
    expect(attentionView({ reason: 'paused' }, false).action).toBe('open')
    expect(attentionView({ reason: 'failed' }, true).action).toBe('open')
  })
  it('recommendation cost: all unknown → unknown, some unknown → at least', () => {
    expect(costText(recommendationCost({ ai_calls: 3, cost_known_usd: '0', cost_unknown_calls: 3 }))).toBe('unknown')
    expect(costText(recommendationCost({ ai_calls: 3, cost_known_usd: '0.10', cost_unknown_calls: 1 }))).toBe('at least $0.10 (1 call unknown)')
    expect(costText(recommendationCost({ ai_calls: 2, cost_known_usd: '0.20', cost_unknown_calls: 0 }))).toBe('$0.20')
  })
  it('tokens text', () => {
    expect(tokensText({ state: 'unknown' })).toBe('unknown')
    expect(tokensText({ state: 'partial', knownValue: { input: 10, output: 2 }, unknownCalls: 2 })).toBe('at least 10 in · 2 out (2 calls unknown)')
  })
  it('policy effect follows effective_new_runs only', () => {
    expect(policyEffectText({ effective_new_runs: 'python_only', ai_enabled: false, latest_version_python_only: false })).toMatch(/switched off/)
    expect(policyEffectText({ effective_new_runs: 'python_only', ai_enabled: true, latest_version_python_only: true })).toMatch(/latest version/)
    expect(policyEffectText({ effective_new_runs: 'unknown', ai_enabled: true, latest_version_python_only: null })).toMatch(/can’t tell/)
  })
  it('rule labels fall back to the rule id', () => {
    expect(ruleLabel('unused_ai_allowance')).toBe('AI allowed but not used')
    expect(ruleLabel('other')).toBe('other')
  })
  it('needs-update and not-connected states are recognised', () => {
    expect(needsUpdate(toErrorState(new ApiError(404, 'x', 'needs_update')))).toBe(true)
    expect(needsUpdate(toErrorState(new ApiError(404, 'x', 'run_not_found')))).toBe(false)
    expect(notConnected(toErrorState(new ApiError(0, 'x', 'not_connected')))).toBe(true)
  })
})
