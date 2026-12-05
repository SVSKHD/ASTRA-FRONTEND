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
      { meta: { conversationId: 'c1', agent: 'general' } },
      { text: 'Hel' },
      { text: 'lo' },
      { done: { conversationId: 'c1', text: '', approvals: [] } },
    ])
  })
  it('turns error codes into fixed words, never the server text', () => {
    expect(readChatEvent('error', '{"code":"budget_exceeded","message":"echo <script>"}')).toEqual({ error: { code: 'budget_exceeded', message: 'echo <script>' } })
    expect(chatErrorText('budget_exceeded')).toMatch(/budget is used up/)
    expect(chatErrorText(null, 401)).toMatch(/Sign in/)
    expect(readChatEvent('text', 'not json')).toBeNull()
  })
})
