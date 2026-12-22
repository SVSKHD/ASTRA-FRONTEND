import { chatErrorText, readChatEvent, sseFrames } from './aiChat'

const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x)))
      c.close()
    },
  })

describe('AI chat stream', () => {
  it('splits SSE frames across chunk boundaries', async () => {
    const frames = []
    for await (const f of sseFrames(stream(['event: meta\ndata: {"conversation_id":"c1","agent":"general"}\n\nevent: te', 'xt\ndata: {"delta":"Hel"}\n\n', 'event: text\r\ndata: {"delta":"lo"}\r\n\r\nevent: done\ndata: {"conversation_id":"c1","approvals":[]}\n\n'])))
      frames.push(readChatEvent(f.event, f.data))
    expect(frames).toEqual([
      { meta: { conversationId: 'c1', agent: 'general', turnId: null, provider: null, model: null } },
      { text: 'Hel' },
      { text: 'lo' },
      { done: { conversationId: 'c1', text: '', approvals: [], messageId: null, usage: { provider: null, model: null, inputTokens: null, outputTokens: null, latencyMs: null, costUsd: null, stopReason: null } } },
    ])
  })
  it('turns error codes into fixed words, never the server text', () => {
    expect(readChatEvent('error', '{"code":"budget_exceeded","message":"echo <script>"}')).toEqual({ error: { code: 'budget_exceeded', message: 'echo <script>' } })
    expect(chatErrorText('budget_exceeded')).toMatch(/budget is used up/)
    expect(chatErrorText(null, 401)).toMatch(/Sign in/)
    expect(readChatEvent('text', 'not json')).toBeNull()
  })
  it('reads the AI-workspace events (usage, tool progress, suggestions, cancel)', () => {
    expect(readChatEvent('done', '{"conversation_id":"c","message_id":7,"text":"x","cost_usd":"0.0123","provider":"anthropic","model":"m","input_tokens":12,"output_tokens":34,"latency_ms":900}')!.done!.usage).toEqual({
      provider: 'anthropic', model: 'm', inputTokens: 12, outputTokens: 34, latencyMs: 900, costUsd: '0.0123', stopReason: null,
    })
    expect(readChatEvent('tool', '{"name":"suggest_task","status":"running","id":"t1"}')!.tool).toMatchObject({ name: 'suggest_task', status: 'running', id: 't1' })
    expect(readChatEvent('suggestion', '{"kind":"task","fields":{"title":"Call bank"}}')).toEqual({ suggestion: { kind: 'task', fields: { title: 'Call bank' } } })
    expect(readChatEvent('cancelled', '{"conversation_id":"c","message_id":9,"text":"part"}')).toEqual({ cancelled: { conversationId: 'c', messageId: 9, text: 'part' } })
    expect(readChatEvent('suggestion', '{"kind":"task"}')).toBeNull()
  })
})
