/**
 * Approval outcomes are reported exactly as Aureon returns them: only `executed` is done.
 * Shapes: engine → app/services/approvals.py (pending | executed | failed, 409 approval_invalidated);
 * Claude tool approvals → app/ai/approvals.py decide() (executed | failed with `error`).
 */
import { aiOutcome, engineOutcome } from '../approvals'

const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 6e4).toISOString()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

async function liveApprovals(route: (req: Request) => Response) {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => route(input instanceof Request ? input : new Request(input, init)))
  return (await import('../approvals')).approvalsService
}

const engine = (status: string, result: Record<string, unknown> | null = null) => ({
  id: 'ap-1', kind: 'github.branch.delete', target: 'o/r', summary: null, risk_level: 'high', status, created_at: iso(5), expires_at: iso(-60),
  payload: {}, received_approvals: 1, required_approvals: 2, artifact_sha256: null, decided_at: null, decided_by: null, executed_at: null,
  policy_subject: null, requested_by: null, result,
})
const ai = (status: string, error: string | null = null) => ({
  id: 'c1', agent: 'trader', action: 'paper_trade', summary: 'Buy', payload: {}, status, conversation_id: null, created_at: iso(2), expires_at: iso(-30), decided_at: iso(0), result: null, error,
})

describe('approval outcome', () => {
  it('engine: executed / failed / pending / invalidated pass through; anything else is unconfirmed, never done', () => {
    expect(engineOutcome(engine('executed')).status).toBe('executed')
    expect(engineOutcome(engine('failed', { error: 'boom' }))).toEqual({ status: 'failed', reason: 'boom' })
    expect(engineOutcome(engine('pending'))).toEqual({ status: 'pending', reason: '1 of 2 approvals so far' })
    expect(engineOutcome(engine('invalidated')).status).toBe('invalidated')
    const odd = engineOutcome(engine('approved'))
    expect(odd.status).toBe('unconfirmed')
    expect(odd.reason).toMatch(/approved/)
  })

  it('Claude tool approval: failed carries Aureon’s error; approved without execution is unconfirmed', () => {
    expect(aiOutcome(ai('executed'))).toEqual({ status: 'executed', reason: '' })
    expect(aiOutcome(ai('failed', 'paper_trade has no executor (not connected)'))).toEqual({ status: 'failed', reason: 'paper_trade has no executor (not connected)' })
    expect(aiOutcome(ai('approved')).status).toBe('unconfirmed')
  })

  it('live: a 2xx for a Claude approval that failed is reported as failed, not executed', async () => {
    const s = await liveApprovals(() => json(ai('failed', 'execution failed (ValueError)')))
    expect(await s.approve('ai:c1', { password: 'pw' })).toEqual({ status: 'failed', reason: 'execution failed (ValueError)' })
  })

  it('live: an engine answer that is not executed is never reported as executed', async () => {
    const s = await liveApprovals(() => json(engine('approved')))
    expect((await s.approve('ap-1', { password: 'pw' })).status).toBe('unconfirmed')
  })
})
