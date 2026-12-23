/** Agent activity comes from Aureon's audit trail (GET /api/v1/audit/events), not the browser log. */
import { toActivity, type AuditEvent } from '../agents'

const ev = (id: number, event_type: string, details: Record<string, unknown>, created_at: string): AuditEvent => ({
  id, event_type, details, created_at, actor_user_id: null, actor_email: id % 2 ? 'owner@x.io' : null, target_user_id: null, ip: null, user_agent: null, request_id: null,
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('agent activity', () => {
  it('keeps only this agent’s and its job’s events, newest first, with who did it', () => {
    const rows = toActivity(
      [
        ev(1, 'agent_paused', { agent_id: 'coder', was_paused: false }, '2020-01-02T10:00:00Z'),
        ev(2, 'scheduled_job_run', { job_id: 'j1' }, '2020-01-02T11:00:00Z'),
        ev(3, 'agent_resumed', { agent_id: 'other' }, '2020-01-02T12:00:00Z'),
        ev(4, 'scheduled_job_run', { job_id: 'j2' }, '2020-01-02T12:00:00Z'),
      ],
      'coder',
      'j1',
    )
    expect(rows.map((r) => [r.id, r.title, r.by])).toEqual([[2, 'Run requested (scheduler job)', 'Aureon'], [1, 'Paused', 'owner@x.io']])
    expect(rows[0].at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  })

  it('live: reads the audit trail by event prefix; a 403 propagates (admin-only)', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_ADAPTER', 'aureon')
    const seen: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init)
      const u = new URL(req.url)
      seen.push(u.pathname + '?' + u.searchParams.get('event_type'))
      const items = u.searchParams.get('event_type') === 'agent_' ? [ev(7, 'agent_paused', { agent_id: 'coder' }, '2020-01-02T10:00:00Z')] : []
      return new Response(JSON.stringify({ items, total: items.length }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const { agentsService } = await import('../agents')
    expect((await agentsService.activity('coder', 'j1'))!.map((r) => r.id)).toEqual([7])
    expect(seen.sort()).toEqual(['/api/v1/audit/events?agent_', '/api/v1/audit/events?scheduled_job_'])

    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response(JSON.stringify({ detail: 'admin only' }), { status: 403, headers: { 'Content-Type': 'application/json' } }))
    await expect(agentsService.activity('coder')).rejects.toMatchObject({ status: 403 })
  })
})
