/**
 * Aureon's AI chat (Claude through the Aureon gateway), as ASTRA dev01 uses it.
 *
 *   POST /api/ai/chat  {message, conversation_id?, agent?}  →  text/event-stream
 *     meta  {conversation_id, agent, turn_id?, provider?, model?}
 *     text  {delta}
 *     tool  {name, status, id?, summary?, latency_ms?}   status "running" when a tool starts
 *     approval {id, action, summary}      a write Claude asked for: decided in the approval inbox
 *     suggestion {kind, fields}           a task / note / reminder Claude proposes (nothing is written)
 *     done  {conversation_id, message_id?, text?, cost_usd?, approvals[], provider?, model?,
 *            input_tokens?, output_tokens?, latency_ms?, stop_reason?}
 *     cancelled {conversation_id, message_id?, text}
 *     error {code, message}
 * The optional fields come with the Aureon AI-workspace update (docs/ai-workspace-api.md).
 *
 * The server's own error message is never shown for a known code (an upstream message
 * can echo input); fixed words are used instead.
 */
import { aureon, errorMessage } from '@/api/client'

export type ChatAgent = 'investments' | 'business' | 'general'

export interface ChatUsage {
  provider: string | null
  model: string | null
  inputTokens: number | null
  outputTokens: number | null
  latencyMs: number | null
  costUsd: string | null
  stopReason: string | null
}
export interface ChatEvent {
  meta?: { conversationId: string; agent: string; turnId: string | null; provider: string | null; model: string | null }
  text?: string
  tool?: { name: string; status: string; id: string | null; summary: string | null; latencyMs: number | null }
  approval?: { id: string; action: string; summary: string }
  suggestion?: { kind: string; fields: Record<string, unknown> }
  done?: { conversationId: string; text: string; approvals: string[]; messageId: number | null; usage: ChatUsage }
  cancelled?: { conversationId: string; messageId: number | null; text: string }
  error?: { code: string; message: string }
}

const ERROR_TEXT: Record<string, string> = {
  ai_not_configured: 'Claude isn’t set up on the server yet · add ANTHROPIC_API_KEY in Environment keys.',
  ai_paused: 'The AI is paused on the server.',
  budget_exceeded: 'This month’s AI budget is used up, so nothing was sent.',
  rate_limited: 'Too many AI requests right now. Wait a moment and try again.',
  refused: 'The model declined to answer that.',
  timeout: 'The model took too long to answer. Try again.',
  upstream_error: 'The AI provider had an error. Try again in a moment.',
  not_found: 'That conversation no longer exists on the server.',
  ai_error: 'The AI request failed on the server.',
  provider_not_configured: 'That provider isn’t set up on this Aureon server.',
  provider_mismatch: 'This conversation uses another provider. Start a new chat for this one.',
  model_not_available: 'That model isn’t available on this Aureon server.',
  attachments_not_supported: 'This model can’t read attachments here. Only Claude reads files and images for now.',
}
export function chatErrorText(code: string | null | undefined, status?: number): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]
  if (status === 401) return 'Sign in to Aureon to use the AI.'
  if (status === 403) return 'Your account can’t use the AI.'
  if (code) return code.replace(/[^a-z0-9]+/gi, ' ').trim()
  return status ? `The server answered ${status}.` : 'The AI request failed.'
}

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : null)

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
      return { meta: { conversationId: str(d.conversation_id), agent: str(d.agent), turnId: strOrNull(d.turn_id), provider: strOrNull(d.provider), model: strOrNull(d.model) } }
    case 'text':
      return typeof d.delta === 'string' && d.delta ? { text: d.delta } : null
    case 'tool':
      return { tool: { name: str(d.name), status: str(d.status), id: strOrNull(d.id), summary: strOrNull(d.summary), latencyMs: num(d.latency_ms) } }
    case 'suggestion':
      return d.fields && typeof d.fields === 'object' ? { suggestion: { kind: str(d.kind), fields: d.fields as Record<string, unknown> } } : null
    case 'cancelled':
      return { cancelled: { conversationId: str(d.conversation_id), messageId: num(d.message_id), text: str(d.text) } }
    case 'approval':
      return { approval: { id: str(d.id), action: str(d.action), summary: str(d.summary) } }
    case 'done':
      return {
        done: {
          conversationId: str(d.conversation_id),
          text: str(d.text),
          approvals: Array.isArray(d.approvals) ? d.approvals.map(str) : [],
          messageId: num(d.message_id),
          usage: {
            provider: strOrNull(d.provider),
            model: strOrNull(d.model),
            inputTokens: num(d.input_tokens),
            outputTokens: num(d.output_tokens),
            latencyMs: num(d.latency_ms),
            costUsd: d.cost_usd == null ? null : str(d.cost_usd),
            stopReason: strOrNull(d.stop_reason),
          },
        },
      }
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

/** What context the person chose to share (titles; the server caps it at 8000 characters). */
export interface ChatWorkspace {
  todos?: { text: string; status?: string; tag?: string }[]
  tasks?: { title: string; status?: string; tag?: string; deadline?: string | null }[]
  reminders?: { title: string; start?: string; repeat?: string }[]
  notes?: { title: string }[]
  totals?: Record<string, number>
}
export interface ChatOptions {
  message: string
  conversationId?: string | null
  agent?: ChatAgent | null
  attachments?: string[]
  workspace?: ChatWorkspace | null
  /** the Aureon AI-workspace update; sent only when set, so an older Aureon still answers */
  provider?: string | null
  model?: string | null
  tools?: 'auto' | 'none' | null
  turnId?: string | null
  signal?: AbortSignal
}

/** One turn. Continue a conversation by passing its id; the first turn gets one in `meta`. */
export async function* streamChat(o: ChatOptions): AsyncGenerator<ChatEvent> {
  const body: Record<string, unknown> = {
    message: o.message.slice(0, 20_000),
    conversation_id: o.conversationId ?? null,
    agent: o.agent ?? null,
    attachments: (o.attachments ?? []).slice(0, 20),
  }
  if (o.workspace) body.workspace = o.workspace
  if (o.provider) body.provider = o.provider
  if (o.model) body.model = o.model
  if (o.tools) body.tools = o.tools
  if (o.turnId) body.turn_id = o.turnId
  const r = await (aureon as unknown as { POST(p: string, i: Record<string, unknown>): Promise<{ data?: unknown; error?: unknown; response: Response }> }).POST('/api/ai/chat', {
    body,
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
