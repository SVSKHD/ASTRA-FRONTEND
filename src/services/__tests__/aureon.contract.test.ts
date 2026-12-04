/**
 * Aureon-mode services against a fake Aureon that answers with the shapes in
 * src/api/openapi.json. Checks paths, methods, bodies and the mapping to UI models.
 */
type Handler = (req: Request, body: unknown) => unknown | Response
const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 6e4).toISOString()

function fakeAureon(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown; csrf: string | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const text = req.method === 'GET' ? '' : await req.clone().text()
    const body = text ? JSON.parse(text) : undefined
    calls.push({ method: req.method, path: url.pathname + url.search, body, csrf: req.headers.get('X-CSRF-Token') })
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === req.method && new RegExp('^' + p.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(url.pathname)
    })
    if (!key) return new Response(JSON.stringify({ detail: 'Not Found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    const out = routes[key](req, body)
    return out instanceof Response ? out : new Response(JSON.stringify(out ?? null), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  return calls
}

async function load() {
  vi.resetModules()
  vi.stubEnv('VITE_ADAPTER', 'aureon')
  return {
    auth: (await import('../auth')).authService,
    agents: (await import('../agents')).agentsService,
    approvals: (await import('../approvals')).approvalsService,
    settings: (await import('../settings')).settingsService,
    github: (await import('../github')).githubService,
    health: (await import('../health')).healthService,
    voice: (await import('../voice')).voiceService,
    client: await import('@/api/client'),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('Aureon contract', () => {
  it('auth: login keeps the CSRF token for later writes; me() maps a 401 to signed out', async () => {
    const s = await load()
    const calls = fakeAureon({
      'POST /api/auth/login': () => ({ user: { id: 'u1', email: 'owner@x.io', role: 'admin', last_login_at: iso(5) }, csrf_token: 'csrf-1', expires_at: iso(-600) }),
      'GET /api/auth/me': () => new Response(JSON.stringify({ detail: 'Not signed in' }), { status: 401 }),
      'POST /api/auth/sessions/revoke-all': () => ({ revoked: 2 }),
      'GET /api/auth/sessions': () => [{ id: 's1', created_at: iso(60), expires_at: iso(-600), ip: '10.0.0.1', user_agent: 'Mozilla/5.0 (iPhone) Safari', current: false }],
    })
    expect(await s.auth.login('owner@x.io', 'pw')).toMatchObject({ email: 'owner@x.io', role: 'admin' })
    expect(calls[0].body).toEqual({ email: 'owner@x.io', password: 'pw' })
    expect(await s.auth.me()).toBeNull()
    expect(await s.auth.revokeAll()).toBe(2)
    expect(calls.at(-1)!.csrf).toBe('csrf-1')
    expect((await s.auth.sessions())[0]).toMatchObject({ id: 's1', ua: 'Safari on iPhone', i: 'smartphone', cur: false })
  })

  it('agents: maps state + scheduler job; run now uses the job id', async () => {
    const s = await load()
    const calls = fakeAureon({
      'GET /api/agents': () => ({
        agents: [
          { id: 'coder', name: 'coding-agent', kind: 'coding', state: 'busy', paused: false, details: {}, host: 'ai-1', version: '1.2', last_activity_at: iso(3), last_heartbeat_at: iso(0), registered_at: iso(999), reported_state: 'busy', seconds_since_heartbeat: 4 },
          { id: 'img', name: 'imaging', kind: 'imaging', state: 'stale', paused: false, details: {}, host: null, version: null, last_activity_at: null, last_heartbeat_at: iso(90), registered_at: iso(999), reported_state: 'idle', seconds_since_heartbeat: 5400 },
          { id: 'res', name: 'research', kind: 'research', state: 'idle', paused: true, details: {}, host: null, version: null, last_activity_at: null, last_heartbeat_at: iso(1), registered_at: iso(999), reported_state: 'idle', seconds_since_heartbeat: 60 },
        ],
      }),
      'GET /api/scheduler/jobs': () => [
        { id: 'job-1', agent_id: 'coder', cron: '0 2 * * *', task: 'nightly', next_run_at: iso(-60), last_run_at: iso(600), last_status: 'succeeded', last_error: null, paused: false, running: true, attempt: 1, consecutive_failures: 0, max_retries: 3, retry_backoff_seconds: 60, timeout_seconds: 600 },
      ],
      'POST /api/scheduler/jobs/{job_id}/run': () => ({}),
      'GET /api/agents/{agent_id}/runs': () => ({ items: [{ id: 1, agent_id: 'coder', attempt: 1, details: {}, duration_ms: 125000, error: null, finished_at: iso(1), scheduled_job_id: 'job-1', started_at: iso(3), status: 'succeeded', task: 'nightly' }], limit: 20, offset: 0, total: 1 }),
    })
    const list = (await s.agents.list())!
    expect(list.map((a) => [a.id, a.status])).toEqual([['coder', 'running'], ['img', 'disconnected'], ['res', 'paused']])
    expect(list[0]).toMatchObject({ icon: 'code', schedule: '0 2 * * *', cmd: 'nightly', jobId: 'job-1', live: true })
    await s.agents.runJob('job-1')
    expect(calls.at(-1)).toMatchObject({ method: 'POST', path: '/api/scheduler/jobs/job-1/run' })
    expect((await s.agents.runs('coder'))![0]).toMatchObject({ dur: '2m', res: 'Succeeded', ok: true })
  })

  it('approvals: engine + Claude tool approvals in one list, decisions routed by source', async () => {
    const s = await load()
    const item = { id: 'ap-9', kind: 'github.pr.merge', target: 'o/r #1', summary: 'Merge it', risk_level: 'high', reauth: 'password', status: 'pending', created_at: iso(5), expires_at: iso(-60), payload: {}, received_approvals: 0, required_approvals: 1, artifact_sha256: null, decided_at: null, decided_by: null, executed_at: null, policy_subject: null, requested_by: null, result: null }
    const calls = fakeAureon({
      'GET /api/v1/approvals/inbox': () => ({ items: [item], total: 1, reauth_stamp_expires_at: null }),
      'GET /api/ai/approvals': () => [{ id: 'c1', action: 'paper_trade', agent: 'trader', summary: 'Buy 10 INFY (paper)', status: 'pending', created_at: iso(2), expires_at: iso(-30), payload: {}, conversation_id: null, decided_at: null, error: null, result: null }],
      'POST /api/v1/approvals/{approval_id}/approve': () => item,
      'POST /api/ai/approvals/{approval_id}': () => ({}),
      'POST /api/v1/approvals/reauth': () => ({ expires_at: iso(-5), stamped_at: iso(0), ttl_seconds: 300 }),
    })
    const list = await s.approvals.inbox()
    expect(list.map((a) => [a.id, a.risk, a.reauth])).toEqual([['ap-9', 'high', 'password'], ['ai:c1', 'high', 'password']])
    await s.approvals.approve('ap-9', { password: 'pw' })
    expect(calls.at(-1)).toMatchObject({ path: '/api/v1/approvals/ap-9/approve', body: { password: 'pw', use_reauth: false } })
    await s.approvals.approve('ap-9', {})
    expect(calls.at(-1)!.body).toEqual({ password: null, use_reauth: true })
    await s.approvals.deny('ai:c1')
    expect(calls.at(-1)).toMatchObject({ path: '/api/ai/approvals/c1', body: { action: 'reject', password: null } })
    await s.approvals.reauth('pw')
    expect(calls.at(-1)).toMatchObject({ path: '/api/v1/approvals/reauth', body: { password: 'pw' } })
  })

  it('approvals: wrong password surfaces the refusal code', async () => {
    const s = await load()
    const { refusal } = await import('../approvals')
    fakeAureon({ 'POST /api/v1/approvals/{approval_id}/approve': () => new Response(JSON.stringify({ detail: { code: 'reauth_failed', detail: 'bad' } }), { status: 403 }) })
    const e = await s.approvals.approve('ap-9', { password: 'x' }).catch((x) => x)
    expect(refusal(e, '')).toBe('That password was not accepted.')
  })

  it('settings: masked list, reveal/put/delete bodies, test result', async () => {
    const s = await load()
    const calls = fakeAureon({
      'GET /api/v1/settings': () => ({
        categories: ['claude'], encryption_ready: true, tests: {},
        settings: [{ key: 'ANTHROPIC_API_KEY', category: 'claude', description: 'Claude API key', is_secret: true, is_set: true, kind: 'secret', managed: false, masked: '••••a1f3', requires_reauth: true, source: 'db', updated_at: iso(60 * 50), value: null, version: 3, expires_at: null, expires_soon: null }],
      }),
      'POST /api/v1/settings/{key}/reveal': () => ({ key: 'ANTHROPIC_API_KEY', live: 'sk-live', db: 'sk-db', env: null, db_present: true, expected: null }),
      'PUT /api/v1/settings/{key}': () => ({}),
      'DELETE /api/v1/settings/{key}': () => ({}),
      'POST /api/v1/settings/{key}/test': () => ({ ok: false, detail: 'invalid x-api-key', category: 'claude', tested_at: iso(0) }),
    })
    const [k] = (await s.settings.list())!
    expect(k).toMatchObject({ id: 'ANTHROPIC_API_KEY', cat: 'claude', kind: 'secret', mask: '••••a1f3', src: 'db', reauth: true, upd: '2 days ago' })
    expect(await s.settings.reveal('ANTHROPIC_API_KEY')).toBe('sk-live')
    expect(calls.at(-1)!.body).toEqual({ password: null })
    await s.settings.put('ANTHROPIC_API_KEY', 'sk-new')
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', body: { value: 'sk-new', password: null } })
    await s.settings.remove('ANTHROPIC_API_KEY')
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/v1/settings/ANTHROPIC_API_KEY' })
    expect(await s.settings.test('ANTHROPIC_API_KEY')).toEqual({ ok: false, detail: 'invalid x-api-key' })
  })

  it('github: connection, repositories and live panes', async () => {
    const s = await load()
    const calls = fakeAureon({
      'GET /api/v1/github/connection': () => ({ configured: true, ok: true, login: 'aureon-bot', allowed_owners: [], allowed_repos: [], api_url: 'https://api.github.com', scopes: [], detail: null, fingerprint: null, last_checked_at: null, last_sync: null, rate_limit: null, token_kind: 'app' }),
      'GET /api/v1/github/repositories': () => ({ items: [{ id: 1, full_name: 'SVSKHD/ASTRA-FRONTEND', name: 'ASTRA-FRONTEND', owner: 'SVSKHD', private: true, archived: false, default_branch: 'dev01', description: 'Vue app', html_url: 'https://github.com/SVSKHD/ASTRA-FRONTEND', pushed_at: iso(120), synced_at: iso(1) }], limit: 100, offset: 0, total: 1 }),
      'GET /api/v1/github/repositories/{owner}/{repo}/pulls': () => ({ items: [{ number: 7, title: 'Glass tokens', state: 'open', draft: false, merged: false, requested_reviewers: ['x'], updated_at: iso(30), html_url: 'https://github.com/pr/7', labels: [], locked: false, base: { ref: 'dev01' }, head: { ref: 'f' }, body: null, closed_at: null, created_at: iso(60), merge_commit_sha: null, merged_at: null, node_id: null, user: 'me' }], page: 1, per_page: 30, has_next: false }),
    })
    expect(await s.github.connection()).toMatchObject({ login: 'aureon-bot' })
    const [repo] = (await s.github.repositories())!
    expect(repo).toMatchObject({ id: 'SVSKHD/ASTRA-FRONTEND', owner: 'SVSKHD', vis: 'private', branch: 'dev01', upd: '2h ago', live: true })
    const rows = await s.github.pane(repo, 'pulls')
    expect(calls.at(-1)!.path).toBe('/api/v1/github/repositories/SVSKHD/ASTRA-FRONTEND/pulls?state=all&per_page=30')
    expect(rows[0]).toMatchObject({ title: '#7 Glass tokens', sub: 'Open · review requested', url: 'https://github.com/pr/7' })
  })

  it('health and voice', async () => {
    const s = await load()
    fakeAureon({
      'GET /api/health/ready': () => new Response(JSON.stringify({ status: 'degraded', checks: { postgres: { ok: true, latency_ms: 2 }, redis: { ok: false, detail: 'timeout' } } }), { status: 503, headers: { 'Content-Type': 'application/json' } }),
      'GET /api/v1/system/integrations': () => ({ ok: false, integrations: { claude: { status: 'ok', configured: true }, dhan: { status: 'down', error: 'session expired' } } }),
      'POST /api/v1/voice/intent': (_r, b) => ({ intent: 'open_approvals', route: '/dev/approvals', params: {}, source: 'grammar', note: null, echo: b }),
    })
    vi.useFakeTimers()
    const p = s.health.ready()
    await vi.runAllTimersAsync()
    expect((await p)?.checks?.redis?.ok).toBe(false)
    vi.useRealTimers()
    expect((await s.health.integrations())?.integrations?.dhan?.error).toBe('session expired')
    expect(await s.voice.intent('open approvals')).toMatchObject({ route: '/dev/approvals' })
  })
})
