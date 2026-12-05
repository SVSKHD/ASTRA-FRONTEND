import { abortSession, createAureonClient, must } from './client'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

describe('API lifecycle', () => {
  it('shares one network request between identical in-flight GETs', async () => {
    let calls = 0
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const c = createAureonClient('http://aureon.test', async () => {
      calls++
      await gate
      return json({ agents: [] })
    })
    const a = c.GET('/api/agents')
    const b = c.GET('/api/agents')
    release()
    const [ra, rb] = await Promise.all([a, b])
    expect(calls).toBe(1)
    expect(must(ra)).toEqual({ agents: [] })
    expect(must(rb)).toEqual({ agents: [] })
    // after it settles, the next read goes to the network again
    await c.GET('/api/agents')
    expect(calls).toBe(2)
  })

  it('never shares writes', async () => {
    let calls = 0
    const c = createAureonClient('http://aureon.test', async () => (calls++, json({})))
    await Promise.all([c.POST('/api/agents/{agent_id}/pause', { params: { path: { agent_id: 'a' } } }), c.POST('/api/agents/{agent_id}/pause', { params: { path: { agent_id: 'a' } } })])
    expect(calls).toBe(2)
  })

  it('sign-out aborts everything still in flight', async () => {
    let started!: () => void
    const inFlight = new Promise<void>((r) => (started = r))
    const c = createAureonClient('http://aureon.test', () => {
      started()
      return new Promise<Response>(() => {}) // the server never answers
    })
    const p = c.GET('/api/v1/approvals/inbox').catch((e) => e)
    await inFlight
    abortSession()
    expect((await p).name).toBe('AbortError')
  })

})
