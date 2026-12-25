import { aiDecisionLine, configPatch, fmtUsd, layoutProposal, parseParamValue, rowsToParams, runTarget, tokensText, usageCost, UNKNOWN } from '../format'
import { proposal, resolution } from './factories'

describe('builder format: unknown is never 0', () => {
  it('cost, tokens and usage', () => {
    expect(fmtUsd(null)).toBe(UNKNOWN)
    expect(fmtUsd('0')).toBe('$0.00')
    expect(fmtUsd('0.0214')).toBe('$0.0214')
    expect(tokensText(null, null)).toBe(UNKNOWN)
    expect(tokensText(0, 0)).toBe('0 in · 0 out')
    expect(tokensText(1200, null)).toBe('1,200 in · unknown out')
    expect(usageCost({ cost_usd: null, unknown_cost_calls: 2 })).toBe('unknown (2 calls without a recorded cost)')
    expect(usageCost({ cost_usd: null, unknown_cost_calls: 0 })).toBe(UNKNOWN)
    expect(usageCost({ cost_usd: '1.5', unknown_cost_calls: 0 })).toBe('$1.50')
  })
})

describe('AI decision line', () => {
  it('says plainly when no AI is needed and what is reused', () => {
    const res = resolution({ outcome: 'reuse_workflow', workflows: [{ workflow_id: 'demo.products_compare', version: 1, title: 't', score: 1, via: 'pattern', python_only: true }] })
    expect(aiDecisionLine(res)).toBe('AI needed: no — reuse demo.products_compare')
    expect(aiDecisionLine(resolution({ outcome: 'compose' }))).toBe('AI needed: no — compose active plugins deterministically')
  })
  it('names the reasons and the gate that blocks it', () => {
    const res = resolution({ outcome: 'capability_gap', ai: { needed: true, reasons: ['missing_capability'], allowed: false, blocked_by: 'request_ai_off', explanation: '' } })
    expect(aiDecisionLine(res)).toBe('AI needed: yes (a plugin must be generated) — blocked: AI is off for this request')
    expect(aiDecisionLine({ ...res, ai: { ...res.ai, allowed: true, blocked_by: null } })).toMatch(/— allowed$/)
  })
})

describe('parameters', () => {
  it('reads JSON when it parses, text otherwise, and flags problems', () => {
    expect(parseParamValue('42')).toBe(42)
    expect(parseParamValue('["a"]')).toEqual(['a'])
    expect(parseParamValue('plain text')).toBe('plain text')
    const out = rowsToParams([{ key: 'a', value: '1' }, { key: '', value: 'x' }, { key: 'a', value: 'two' }, { key: '', value: '' }])
    expect(out.params).toEqual({ a: 'two' })
    expect(out.problems).toHaveLength(2)
  })
  it('a config edit becomes set and remove operations', () => {
    expect(configPatch('s', { a: 1, b: 2 }, { a: 1, b: 3, c: 'x' })).toEqual([{ step: 's', path: 'config.b', value: 3 }, { step: 's', path: 'config.c', value: 'x' }])
    expect(configPatch('s', { a: 1 }, {})).toEqual([{ step: 's', path: 'config.a', remove: true }])
    expect(configPatch('s', { a: [1] }, { a: [1] })).toEqual([])
  })
})

describe('proposal layout and run target', () => {
  it('uses the compiled plan levels and draws one edge per dependency', () => {
    const p = proposal()
    const l = layoutProposal(p.nodes, p.edges, p.compile.levels)
    expect(l.levels).toEqual([['a'], ['b']])
    expect(l.source).toBe('plan')
    expect(l.edges.map((e) => `${e.from}>${e.to}`)).toEqual(['a>b'])
  })
  it('falls back to dependencies and flags a cycle', () => {
    const p = proposal()
    const nodes = [{ ...p.nodes[0], depends_on: ['b'] }, p.nodes[1]]
    const l = layoutProposal(nodes, [], null)
    expect(l.cyclic).toBe(true)
    expect(l.source).toBe('edges')
  })
  it('only a published or reused approved version is runnable', () => {
    expect(runTarget(proposal())).toBeNull()
    expect(runTarget(proposal({ published_workflow_id: 'wf.p', published_version: 2, status: 'published' }))).toEqual({ workflowId: 'wf.p', version: 2, how: 'published' })
    expect(runTarget(proposal({ origin: 'reuse', reused_workflow_id: 'wf.r', reused_version: 4 }))).toEqual({ workflowId: 'wf.r', version: 4, how: 'reused' })
    expect(runTarget(proposal({ origin: 'reuse', reused_workflow_id: 'wf.r', reused_version: 4, status: 'superseded' }))).toBeNull()
  })
})
