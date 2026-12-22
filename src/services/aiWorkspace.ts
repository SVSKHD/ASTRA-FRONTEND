/**
 * The AI workspace on Aureon (docs/ai-workspace-api.md): providers and models, conversations
 * (search, rename, archive, delete, fork), cancel, fast text intelligence (correct, extract),
 * artifacts and transcription.
 *
 * Routes added by the Aureon AI-workspace PR may not be deployed yet. Each one is feature-detected:
 * a 404/405 for the route itself marks that capability `missing`, and the app says "needs an
 * Aureon update" instead of failing or faking it. Nothing here ever simulates an AI answer.
 * Provider keys never reach the browser: the server only says whether a provider is configured.
 */
import { ApiError, aureon, csrfToken, errorMessage, useMockAdapters } from '@/api/client'

type Res = { data?: unknown; error?: unknown; response: Response }
type Untyped = {
  GET(path: string, init?: Record<string, unknown>): Promise<Res>
  POST(path: string, init?: Record<string, unknown>): Promise<Res>
  PATCH(path: string, init?: Record<string, unknown>): Promise<Res>
  DELETE(path: string, init?: Record<string, unknown>): Promise<Res>
}
const api = aureon as unknown as Untyped

/* ---------------- types (the contract) ---------------- */

export type ProviderId = 'anthropic' | 'google' | 'openai'
export interface ModelInfo {
  id: string
  name: string
  inputUsdPerMtok: string | null
  outputUsdPerMtok: string | null
  default: boolean
}
export interface ProviderInfo {
  id: ProviderId
  name: string
  configured: boolean
  reason: string
  tools: boolean
  vision: boolean
  models: ModelInfo[]
}
export interface ProvidersInfo {
  /** false when this Aureon has no /api/ai/providers yet: only Claude with the server's model */
  discovered: boolean
  default: { provider: ProviderId; model: string | null }
  fast: { provider: ProviderId; model: string | null }
  providers: ProviderInfo[]
  transcription: { configured: boolean; reason: string; languages: string[] }
}

export interface ConversationSummary {
  id: string
  title: string
  agent: string
  provider: ProviderId
  model: string | null
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  forkedFrom: { conversationId: string; messageId: number } | null
  messageCount: number | null
}
export interface StoredMessage {
  id: number
  role: 'user' | 'assistant' | 'system' | string
  content: string
  createdAt: string
  costUsd: string | null
  model: string | null
  provider: ProviderId | null
  status: string | null
}
export interface ConversationDetail extends ConversationSummary {
  messages: StoredMessage[]
}

export type CorrectMode = 'correct' | 'refine' | 'structure' | 'summarize' | 'professional' | 'translate'
export interface CorrectResult {
  text: string
  mode: CorrectMode
  notes: string[]
  model: string
  costUsd: string | null
}
export interface ExtractedTask {
  title: string
  description: string
  projectId: string | null
  checklist: string[]
  date: string | null
  time: string | null
  tags: string[]
  reminder: { date: string; time: string } | null
  dependsOn: number[]
  sourceQuote: string
}
export interface ExtractedNote {
  title: string
  markdown: string
}
export interface ExtractResult {
  tasks: ExtractedTask[]
  notes: ExtractedNote[]
  questions: string[]
  model: string
  costUsd: string | null
}
export type ExtractSource = 'voice' | 'message' | 'conversation' | 'audio' | 'document' | 'selection' | 'artifact'

export type ArtifactKind = 'code' | 'html' | 'vue' | 'react' | 'markdown' | 'table' | 'mermaid' | 'chart' | 'json' | 'svg' | 'document'
export interface ArtifactSummary {
  id: string
  kind: ArtifactKind
  title: string
  language: string | null
  conversationId: string | null
  messageId: number | null
  version: number
  createdAt: string
  updatedAt: string
}
export interface ArtifactVersionInfo {
  version: number
  createdAt: string
  source: 'ai' | 'user' | string
  note: string | null
  size: number
}
export interface ArtifactDetail extends ArtifactSummary {
  content: string
  versions: ArtifactVersionInfo[]
}
export interface Transcript {
  text: string
  language: string
  durationS: number | null
  segments: { start: number; end: number; text: string }[]
}

/* ---------------- capability detection ---------------- */

export type Capability = 'providers' | 'manageConversations' | 'fork' | 'cancel' | 'correct' | 'extract' | 'artifacts' | 'transcribe' | 'chatOptions'
/** what this Aureon has, learned from the routes themselves (true until a call proves otherwise) */
export const missing = new Set<Capability>()
export const NEEDS_UPDATE = 'This needs the Aureon AI-workspace update, which isn’t on this server yet.'

export class AiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
  ) {
    super(message)
  }
}
const FIXED: Record<string, string> = {
  provider_not_configured: 'That provider isn’t set up on this Aureon server.',
  provider_mismatch: 'This conversation uses another provider. Start a new chat for this one.',
  model_not_available: 'That model isn’t available on this Aureon server.',
  budget_exceeded: 'This month’s AI budget is used up, so nothing was sent.',
  rate_limited: 'Too many AI requests right now. Wait a moment and try again.',
  transcription_not_configured: 'Transcription isn’t set up on this Aureon server yet (a self-hosted Whisper service).',
  too_many_versions: 'This artifact has the most versions it can keep.',
  not_found: 'That no longer exists on the server.',
  ai_not_configured: 'Claude isn’t set up on the server yet.',
  ai_paused: 'The AI is paused on the server.',
  timeout: 'The AI took too long to answer. Try again.',
  upstream_error: 'The AI provider had an error. Try again in a moment.',
  attachments_not_supported: 'This model can’t read attachments here. Only Claude reads files and images for now.',
  invalid_model_output: 'The AI answered in a form Aureon couldn’t check, so nothing was used. Try again.',
  content_too_large: 'This artifact is larger than Aureon keeps (1 MB per version).',
  turn_not_found: 'That answer has already finished.',
  too_large: 'That recording is too large to transcribe.',
  unsupported_audio: 'Aureon can’t read that audio format.',
  transcription_unavailable: 'The transcription service isn’t answering right now.',
}
/** a route the server doesn't have (rather than a missing record): FastAPI answers {"detail":"Not Found"} */
const routeMissing = (r: Res) => (r.response.status === 404 && (r.error as { detail?: unknown })?.detail === 'Not Found') || r.response.status === 405

async function call<T>(cap: Capability, p: Promise<Res>): Promise<T> {
  const r = await p
  if (routeMissing(r)) {
    missing.add(cap)
    throw new AiError(NEEDS_UPDATE, r.response.status, 'needs_update')
  }
  if (!r.response.ok || r.error !== undefined) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    throw new AiError((code && FIXED[code]) || message, r.response.status, code ?? null)
  }
  return r.data as T
}
const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const sn = (v: unknown) => (typeof v === 'string' ? v : null)

/* ---------------- mappers (server → app) ---------------- */

type Raw = Record<string, unknown>
const conv = (x: Raw): ConversationSummary => ({
  id: s(x.id),
  title: s(x.title) || 'New chat',
  agent: s(x.agent),
  provider: ((x.provider as ProviderId) || 'anthropic') as ProviderId,
  model: sn(x.model),
  createdAt: s(x.created_at),
  updatedAt: s(x.updated_at),
  archivedAt: sn(x.archived_at),
  forkedFrom: x.forked_from ? { conversationId: s((x.forked_from as Raw).conversation_id), messageId: Number((x.forked_from as Raw).message_id) } : null,
  messageCount: typeof x.message_count === 'number' ? x.message_count : null,
})
const art = (x: Raw): ArtifactSummary => ({
  id: s(x.id),
  kind: s(x.kind) as ArtifactKind,
  title: s(x.title),
  language: sn(x.language),
  conversationId: sn(x.conversation_id),
  messageId: typeof x.message_id === 'number' ? x.message_id : null,
  version: Number(x.version ?? x.current_version ?? 1),
  createdAt: s(x.created_at),
  updatedAt: s(x.updated_at),
})

/* ---------------- service ---------------- */

export const aiWorkspace = {
  /** Providers and models. Without the route: Claude only, the server's own model (honest). */
  async providers(): Promise<ProvidersInfo> {
    try {
      const d = await call<Raw>('providers', api.GET('/api/ai/providers'))
      const prov = (Array.isArray(d.providers) ? d.providers : []) as Raw[]
      const def = (d.default ?? {}) as Raw
      const fast = (d.fast ?? {}) as Raw
      const tr = (d.transcription ?? {}) as Raw
      return {
        discovered: true,
        default: { provider: (s(def.provider) || 'anthropic') as ProviderId, model: sn(def.model) },
        fast: { provider: (s(fast.provider) || 'anthropic') as ProviderId, model: sn(fast.model) },
        providers: prov.map((p) => ({
          id: s(p.id) as ProviderId,
          name: s(p.name),
          configured: p.configured === true,
          reason: s(p.reason),
          tools: p.tools === true,
          vision: p.vision === true,
          models: ((Array.isArray(p.models) ? p.models : []) as Raw[]).map((m) => ({
            id: s(m.id),
            name: s(m.name) || s(m.id),
            inputUsdPerMtok: sn(m.input_usd_per_mtok),
            outputUsdPerMtok: sn(m.output_usd_per_mtok),
            default: m.default === true,
          })),
        })),
        transcription: { configured: tr.configured === true, reason: s(tr.reason), languages: Array.isArray(tr.languages) ? tr.languages.map(s) : [] },
      }
    } catch (e) {
      if ((e as AiError).code !== 'needs_update') throw e
      return {
        discovered: false,
        default: { provider: 'anthropic', model: null },
        fast: { provider: 'anthropic', model: null },
        providers: [
          { id: 'anthropic', name: 'Claude', configured: true, reason: '', tools: true, vision: true, models: [] },
          { id: 'google', name: 'Gemini', configured: false, reason: NEEDS_UPDATE, tools: false, vision: true, models: [] },
          { id: 'openai', name: 'GPT', configured: false, reason: NEEDS_UPDATE, tools: false, vision: true, models: [] },
        ],
        transcription: { configured: false, reason: NEEDS_UPDATE, languages: [] },
      }
    }
  },

  async conversations(o: { q?: string; archived?: 'false' | 'true' | 'all'; limit?: number; offset?: number } = {}): Promise<{ items: ConversationSummary[]; total: number }> {
    const query: Raw = { limit: o.limit ?? 50, offset: o.offset ?? 0 }
    // search and archive filters exist only after the update; without them the plain list is honest
    if (!missing.has('manageConversations')) {
      if (o.q) query.q = o.q
      if (o.archived && o.archived !== 'false') query.archived = o.archived
    }
    const d = await call<Raw>('manageConversations', api.GET('/api/ai/conversations', { params: { query } }))
    const items = ((d.items ?? []) as Raw[]).map(conv)
    return { items, total: Number(d.total ?? items.length) }
  },
  async conversation(id: string): Promise<ConversationDetail> {
    const d = await call<Raw>('manageConversations', api.GET('/api/ai/conversations/{conversation_id}', { params: { path: { conversation_id: id } } }))
    return {
      ...conv(d),
      messages: ((d.messages ?? []) as Raw[]).map((m) => ({
        id: Number(m.id),
        role: s(m.role),
        content: s(m.content),
        createdAt: s(m.created_at),
        costUsd: sn(m.cost_usd),
        model: sn(m.model),
        provider: (sn(m.provider) as ProviderId | null) ?? null,
        status: sn(m.status),
      })),
    }
  },
  async updateConversation(id: string, patch: { title?: string; archived?: boolean; model?: string }): Promise<ConversationSummary> {
    return conv(await call<Raw>('manageConversations', api.PATCH('/api/ai/conversations/{conversation_id}', { params: { path: { conversation_id: id } }, body: patch })))
  },
  async deleteConversation(id: string): Promise<void> {
    await call('manageConversations', api.DELETE('/api/ai/conversations/{conversation_id}', { params: { path: { conversation_id: id } }, parseAs: 'text' }))
  },
  async fork(id: string, messageId: number, include: 'before' | 'through'): Promise<ConversationSummary> {
    return conv(await call<Raw>('fork', api.POST('/api/ai/conversations/{conversation_id}/fork', { params: { path: { conversation_id: id } }, body: { message_id: messageId, include } })))
  },
  async cancel(turnId: string): Promise<boolean> {
    const d = await call<Raw>('cancel', api.POST('/api/ai/chat/{turn_id}/cancel', { params: { path: { turn_id: turnId } } }))
    return d.cancelled === true
  },

  async correct(body: { text: string; mode: CorrectMode; targetLanguage?: string | null; languageHint?: string | null; vocabulary?: string[] }, signal?: AbortSignal): Promise<CorrectResult> {
    const d = await call<Raw>(
      'correct',
      api.POST('/api/ai/correct', {
        body: { text: body.text.slice(0, 8000), mode: body.mode, target_language: body.targetLanguage ?? null, language_hint: body.languageHint ?? null, vocabulary: (body.vocabulary ?? []).slice(0, 200) },
        signal,
      }),
    )
    return { text: s(d.text), mode: (s(d.mode) || body.mode) as CorrectMode, notes: Array.isArray(d.notes) ? d.notes.map(s) : [], model: s(d.model), costUsd: sn(d.cost_usd) }
  },
  async extract(body: { text: string; source: ExtractSource; today: string; timezone: string; projects: { id: string; name: string }[]; vocabulary?: string[] }, signal?: AbortSignal): Promise<ExtractResult> {
    const d = await call<Raw>(
      'extract',
      api.POST('/api/ai/extract', {
        body: { text: body.text.slice(0, 20_000), source: body.source, today: body.today, timezone: body.timezone, projects: body.projects.slice(0, 100), vocabulary: (body.vocabulary ?? []).slice(0, 200) },
        signal,
      }),
    )
    const tasks = ((d.tasks ?? []) as Raw[]).map((t) => ({
      title: s(t.title),
      description: s(t.description),
      projectId: sn(t.project_id),
      checklist: Array.isArray(t.checklist) ? t.checklist.map(s).filter(Boolean) : [],
      date: sn(t.date),
      time: sn(t.time),
      tags: Array.isArray(t.tags) ? t.tags.map(s).filter(Boolean) : [],
      reminder: t.reminder && typeof t.reminder === 'object' ? { date: s((t.reminder as Raw).date), time: s((t.reminder as Raw).time) } : null,
      dependsOn: Array.isArray(t.depends_on) ? t.depends_on.map(Number).filter((n) => Number.isInteger(n)) : [],
      sourceQuote: s(t.source_quote),
    }))
    const notes = ((d.notes ?? []) as Raw[]).map((n) => ({ title: s(n.title), markdown: s(n.markdown) }))
    return { tasks, notes, questions: Array.isArray(d.questions) ? d.questions.map(s) : [], model: s(d.model), costUsd: sn(d.cost_usd) }
  },

  async artifacts(o: { conversationId?: string; limit?: number; offset?: number } = {}): Promise<ArtifactSummary[]> {
    const query: Raw = { limit: o.limit ?? 100, offset: o.offset ?? 0 }
    if (o.conversationId) query.conversation_id = o.conversationId
    const d = await call<Raw>('artifacts', api.GET('/api/ai/artifacts', { params: { query } }))
    return ((d.items ?? []) as Raw[]).map(art)
  },
  async artifact(id: string): Promise<ArtifactDetail> {
    const d = await call<Raw>('artifacts', api.GET('/api/ai/artifacts/{id}', { params: { path: { id } } }))
    return {
      ...art(d),
      content: s(d.content),
      versions: ((d.versions ?? []) as Raw[]).map((v) => ({ version: Number(v.version), createdAt: s(v.created_at), source: s(v.source), note: sn(v.note), size: Number(v.size ?? 0) })),
    }
  },
  async artifactVersion(id: string, version: number): Promise<string> {
    const d = await call<Raw>('artifacts', api.GET('/api/ai/artifacts/{id}/versions/{version}', { params: { path: { id, version } } }))
    return s(d.content)
  },
  async createArtifact(b: { kind: ArtifactKind; title: string; language?: string | null; content: string; conversationId?: string | null; messageId?: number | null }): Promise<ArtifactSummary> {
    return art(
      await call<Raw>(
        'artifacts',
        api.POST('/api/ai/artifacts', { body: { kind: b.kind, title: b.title.slice(0, 200), language: b.language ?? null, content: b.content, conversation_id: b.conversationId ?? null, message_id: b.messageId ?? null } }),
      ),
    )
  },
  async addVersion(id: string, content: string, source: 'ai' | 'user', note?: string): Promise<ArtifactSummary> {
    return art(await call<Raw>('artifacts', api.POST('/api/ai/artifacts/{id}/versions', { params: { path: { id } }, body: { content, source, note: note ?? null } })))
  },
  async restoreVersion(id: string, version: number): Promise<ArtifactSummary> {
    return art(await call<Raw>('artifacts', api.POST('/api/ai/artifacts/{id}/restore', { params: { path: { id } }, body: { version } })))
  },
  async renameArtifact(id: string, title: string): Promise<ArtifactSummary> {
    return art(await call<Raw>('artifacts', api.PATCH('/api/ai/artifacts/{id}', { params: { path: { id } }, body: { title: title.slice(0, 200) } })))
  },
  async deleteArtifact(id: string): Promise<void> {
    await call('artifacts', api.DELETE('/api/ai/artifacts/{id}', { params: { path: { id } }, parseAs: 'text' }))
  },

  /** Upload an attachment for chat (images, PDF, spreadsheets); returns its id for `attachments`. */
  async attach(file: File, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<{ id: string; name: string; kind: string; size: number }> {
    // XHR for real upload progress (fetch has none); cookies and CSRF as the client sends them
    const fd = new FormData()
    fd.append('file', file, file.name)
    const d = await xhrUpload('/api/ai/attachments', fd, onProgress, signal)
    return { id: s(d.id), name: s(d.name) || file.name, kind: s(d.kind), size: Number(d.size ?? file.size) }
  },
  async transcribe(file: Blob, name: string, language?: string | null, onProgress?: (f: number) => void, signal?: AbortSignal): Promise<Transcript> {
    const fd = new FormData()
    fd.append('file', file, name)
    if (language) fd.append('language', language)
    let d: Raw
    try {
      d = await xhrUpload('/api/v1/voice/transcribe', fd, onProgress, signal)
    } catch (e) {
      if ((e as AiError).code === 'needs_update') missing.add('transcribe')
      throw e
    }
    return {
      text: s(d.text),
      language: s(d.language),
      durationS: typeof d.duration_s === 'number' ? d.duration_s : null,
      segments: ((d.segments ?? []) as Raw[]).map((x) => ({ start: Number(x.start), end: Number(x.end), text: s(x.text) })),
    }
  },
}

function xhrUpload(url: string, fd: FormData, onProgress?: (f: number) => void, signal?: AbortSignal): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', url)
    x.withCredentials = true
    const t = csrfToken()
    if (t) x.setRequestHeader('X-CSRF-Token', t)
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    x.onload = () => {
      let body: unknown = null
      try {
        body = JSON.parse(x.responseText || 'null')
      } catch {
        body = null
      }
      if (x.status >= 200 && x.status < 300) return resolve((body ?? {}) as Raw)
      if ((x.status === 404 && (body as { detail?: unknown })?.detail === 'Not Found') || x.status === 405) return reject(new AiError(NEEDS_UPDATE, x.status, 'needs_update'))
      if (x.status === 413) return reject(new AiError('That file is too big for the server.', 413, 'too_large'))
      const { message, code } = errorMessage(body, `Aureon answered HTTP ${x.status}`)
      reject(new AiError((code && FIXED[code]) || message, x.status, code ?? null))
    }
    x.onerror = () => reject(new AiError('The upload didn’t reach the server.', 0, 'network'))
    x.onabort = () => reject(new DOMException('aborted', 'AbortError'))
    signal?.addEventListener('abort', () => x.abort(), { once: true })
    x.send(fd)
  })
}

/** The prototype (mock adapters) has no AI: the workspace says so instead of inventing answers. */
export const aiAvailable = () => !useMockAdapters()
export { ApiError }
