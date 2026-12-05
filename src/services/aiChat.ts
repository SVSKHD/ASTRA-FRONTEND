/**
 * Aureon's AI chat (Claude through the Aureon gateway), as ASTRA dev01 uses it.
 *
 *   POST /api/ai/chat  {message, conversation_id?, agent?}  →  text/event-stream
 *     meta  {conversation_id, agent}
 *     text  {delta}
 *     tool  {name, status}
 *     approval {id, action, summary}      a write Claude asked for: decided in the approval inbox
 *     done  {conversation_id, text?, cost_usd?, approvals[]}
 *     error {code, message}
 *
 * The server's own error message is never shown for a known code (an upstream message
 * can echo input); fixed words are used instead.
 */
import { aureon, errorMessage } from '@/api/client'

export type ChatAgent = 'investments' | 'business' | 'general'

export interface ChatEvent {
  meta?: { conversationId: string; agent: string }
  text?: string
  tool?: { name: string; status: string }
  approval?: { id: string; action: string; summary: string }
  done?: { conversationId: string; text: string; approvals: string[] }
  error?: { code: string; message: string }
}

const ERROR_TEXT: Record<string, string> = {
  ai_not_configured: 'Claude isn’t set up on the server yet · add ANTHROPIC_API_KEY in Environment keys.',
  ai_paused: 'The AI is paused on the server.',
  budget_exceeded: 'This month’s AI budget is used up, so nothing was sent to Claude.',
  rate_limited: 'Too many AI requests right now. Wait a moment and try again.',
  refused: 'Claude declined to answer that.',
  timeout: 'Claude took too long to answer. Try again.',
  upstream_error: 'Claude had an error. Try again in a moment.',
  not_found: 'That conversation no longer exists on the server.',
  ai_error: 'The AI request failed on the server.',
}
export function chatErrorText(code: string | null | undefined, status?: number): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]
  if (status === 401) return 'Sign in to Aureon to use the AI.'
  if (status === 403) return 'Your account can’t use the AI.'
  if (code) return code.replace(/[^a-z0-9]+/gi, ' ').trim()
  return status ? `The server answered ${status}.` : 'The AI request failed.'
}

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

/** One SSE frame → a ChatEvent (null for anything else). */
export function readChatEvent(name: string, raw: string): ChatEvent | null {
  let d: Record<string, unknown>
  try {
    d = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return null
  }
  switch (name) {
    case 'meta':
      return { meta: { conversationId: str(d.conversation_id), agent: str(d.agent) } }
    case 'text':
      return typeof d.delta === 'string' && d.delta ? { text: d.delta } : null
    case 'tool':
      return { tool: { name: str(d.name), status: str(d.status) } }
    case 'approval':
      return { approval: { id: str(d.id), action: str(d.action), summary: str(d.summary) } }
    case 'done':
      return { done: { conversationId: str(d.conversation_id), text: str(d.text), approvals: Array.isArray(d.approvals) ? d.approvals.map(str) : [] } }
    case 'error':
      return { error: { code: str(d.code), message: str(d.message) } }
    default:
      return null
  }
}

/** Split an SSE byte stream into (event, data) frames. */
export async function* sseFrames(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (value) buf += dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const frame = buf.slice(0, i)
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '')
      let event = 'message'
      const data: string[] = []
      for (const line of frame.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
      if (data.length) yield { event, data: data.join('\n') }
    }
    if (done) return
  }
}

export class ChatError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
  ) {
    super(message)
  }
}

/** One turn. Continue a conversation by passing its id; the first turn gets one in `meta`. */
export async function* streamChat(o: { message: string; conversationId?: string | null; agent?: ChatAgent | null; signal?: AbortSignal }): AsyncGenerator<ChatEvent> {
  const r = await aureon.POST('/api/ai/chat', {
    body: { message: o.message.slice(0, 20_000), conversation_id: o.conversationId ?? null, agent: o.agent ?? null, attachments: [] },
    parseAs: 'stream',
    signal: o.signal,
  })
  if (!r.response.ok || !r.data) {
    const body = await r.response.json().catch(() => r.error ?? null)
    const { code } = errorMessage(body)
    throw new ChatError(chatErrorText(code, r.response.status), r.response.status, code ?? null)
  }
  for await (const f of sseFrames(r.data as ReadableStream<Uint8Array>)) {
    const ev = readChatEvent(f.event, f.data)
    if (ev) yield ev
  }
}
