/**
 * AI Chat: conversations on Aureon, streamed answers, Compare mode.
 *
 * A Panel is one conversation stream. Single chat uses one panel; Compare uses two, each with its
 * own provider, model, conversation, stream, cancel and activity (no shared state between them),
 * and with tools off so the same prompt can't write twice.
 *
 * Truth rules: nothing is simulated. Answers, usage, cost and activity come only from Aureon's
 * stream; a provider that isn't configured is shown as such and can't be picked; capabilities the
 * server doesn't have yet (rename, fork, cancel…) say "needs an Aureon update".
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { ChatError, streamChat, type ChatUsage, type ChatWorkspace } from '@/services/aiChat'
import { AiError, NEEDS_UPDATE, aiAvailable, aiWorkspace, missing, type ConversationSummary, type ProviderId, type ProvidersInfo } from '@/services/aiWorkspace'
import { useUi } from '@/stores/ui'
import { uid } from '@/lib/util'

export type ActivityState =
  | 'idle' | 'listening' | 'transcribing' | 'understanding' | 'thinking' | 'searching' | 'tools'
  | 'artifact' | 'streaming' | 'completed' | 'failed' | 'cancelled'

export interface ActivityEvent {
  key: string
  at: number
  kind: 'sent' | 'meta' | 'tool' | 'first-token' | 'artifact' | 'suggestion' | 'done' | 'cancelled' | 'error'
  label: string
  detail?: string
  status?: string
  ms?: number | null
}
export interface Suggestion {
  kind: string
  fields: Record<string, unknown>
}
export interface UiMessage {
  key: string
  /** server id (known after the turn is saved) */
  id: number | null
  role: 'user' | 'assistant'
  content: string
  status: 'streaming' | 'complete' | 'cancelled' | 'error'
  error?: string
  model?: string | null
  provider?: ProviderId | null
  usage?: ChatUsage | null
  suggestions?: Suggestion[]
  attachments?: { id: string; name: string; kind: string }[]
  /** shared context, shown as chips on the user message */
  context?: string[]
  /** stopped on screen only: this Aureon can't cancel, so it may still finish and save the answer */
  detached?: boolean
}
export interface Panel {
  key: string
  provider: ProviderId
  model: string | null
  conversationId: string | null
  messages: UiMessage[]
  busy: boolean
  turnId: string | null
  activity: ActivityState
  events: ActivityEvent[]
  startedAt: number
  firstTokenAt: number
  endedAt: number
  /** the stream reader of the running turn */
  abort: AbortController | null
}

export interface ContextItem {
  key: string
  kind: 'project' | 'task' | 'note'
  id: string
  label: string
  /** the text sent with the message (explicitly chosen by the person) */
  body: string
}
export interface PendingAttachment {
  key: string
  name: string
  kind: string
  size: number
  progress: number
  id: string | null
  error: string | null
  previewUrl: string | null
  abort: AbortController
}

const PREF = 'astra-chat-prefs'
const CONTEXT_MAX = 12_000

function newPanel(provider: ProviderId, model: string | null): Panel {
  return { key: uid('p'), provider, model, conversationId: null, messages: [], busy: false, turnId: null, activity: 'idle', events: [], startedAt: 0, firstTokenAt: 0, endedAt: 0, abort: null }
}
const readPrefs = (): { model?: string; compare?: [string, string | null, string, string | null] } => {
  try {
    return JSON.parse(localStorage.getItem(PREF) || '{}')
  } catch {
    return {}
  }
}

export const useChat = defineStore('chat', () => {
  const ui = useUi()
  const available = aiAvailable()
  const providers = shallowRef<ProvidersInfo | null>(null)
  const providersError = ref('')

  /* ---------- history ---------- */
  const list = ref<ConversationSummary[]>([])
  const total = ref(0)
  const q = ref('')
  const archived = ref(false)
  const listLoading = ref(false)
  const listError = ref('')
  let listSeq = 0

  /* ---------- panels ---------- */
  const mode = ref<'single' | 'compare'>('single')
  const panels = reactive<Panel[]>([newPanel('anthropic', null)])
  const single = computed(() => panels[0])
  const busy = computed(() => panels.some((p) => p.busy))

  /* ---------- composer ---------- */
  const context = ref<ContextItem[]>([])
  const attachments = ref<PendingAttachment[]>([])

  async function init() {
    if (!available) return
    if (!providers.value) await loadProviders()
    if (!list.value.length) void loadList()
  }
  async function loadProviders() {
    try {
      providersError.value = ''
      providers.value = await aiWorkspace.providers()
      const prefs = readPrefs()
      const p0 = panels[0]
      if (!p0.model) p0.model = modelOk('anthropic', prefs.model) ? prefs.model! : defaultModel('anthropic')
    } catch (e) {
      providersError.value = (e as Error).message
    }
  }
  const provider = (id: ProviderId) => providers.value?.providers.find((p) => p.id === id)
  const defaultModel = (id: ProviderId): string | null => {
    const p = provider(id)
    if (!p) return null
    if (providers.value?.default.provider === id && providers.value.default.model) return providers.value.default.model
    return p.models.find((m) => m.default)?.id ?? p.models[0]?.id ?? null
  }
  const modelOk = (id: ProviderId, model?: string | null) => !!model && !!provider(id)?.models.some((m) => m.id === model)
  const modelName = (id: ProviderId, model: string | null) => provider(id)?.models.find((m) => m.id === model)?.name ?? model ?? (provider(id)?.name || id)
  function savePrefs() {
    try {
      const c = mode.value === 'compare' && panels.length === 2 ? [panels[0].provider, panels[0].model, panels[1].provider, panels[1].model] : readPrefs().compare
      localStorage.setItem(PREF, JSON.stringify({ model: panels[0].provider === 'anthropic' ? panels[0].model : readPrefs().model, compare: c }))
    } catch {
      /* a convenience only */
    }
  }

  async function loadList(more = false) {
    if (!available) return
    const my = ++listSeq
    listLoading.value = true
    listError.value = ''
    try {
      const r = await aiWorkspace.conversations({ q: q.value.trim() || undefined, archived: archived.value ? 'true' : 'false', offset: more ? list.value.length : 0, limit: 40 })
      if (my !== listSeq) return
      list.value = more ? [...list.value, ...r.items] : r.items
      total.value = r.total
    } catch (e) {
      if (my === listSeq) listError.value = (e as Error).message
    } finally {
      if (my === listSeq) listLoading.value = false
    }
  }

  /* ---------- open / new ---------- */
  async function open(id: string) {
    if (mode.value === 'compare') setMode('single')
    const p = panels[0]
    stopDisplay(p)
    p.conversationId = id
    p.messages = []
    p.events = []
    p.activity = 'idle'
    try {
      const d = await aiWorkspace.conversation(id)
      if (p.conversationId !== id) return
      p.provider = d.provider
      if (d.model) p.model = d.model
      p.messages = d.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ key: 'm' + m.id, id: m.id, role: m.role as 'user' | 'assistant', content: m.content, status: m.status === 'cancelled' ? 'cancelled' : 'complete', model: m.model, provider: m.provider, usage: m.costUsd ? { provider: m.provider, model: m.model, inputTokens: null, outputTokens: null, latencyMs: null, costUsd: m.costUsd, stopReason: null } : null }))
    } catch (e) {
      ui.toast((e as Error).message, 'error')
      p.conversationId = null
    }
  }
  function newChat() {
    for (const p of panels) {
      stopDisplay(p)
      p.conversationId = null
      p.messages = []
      p.events = []
      p.activity = 'idle'
    }
  }
  function setMode(m: 'single' | 'compare') {
    if (mode.value === m) return
    for (const p of panels) stopDisplay(p)
    mode.value = m
    if (m === 'compare') {
      const prefs = readPrefs().compare
      const a = newPanel('anthropic', defaultModel('anthropic'))
      const b = newPanel('anthropic', null)
      if (prefs) {
        if (provider(prefs[0] as ProviderId)?.configured && modelOk(prefs[0] as ProviderId, prefs[1])) Object.assign(a, { provider: prefs[0], model: prefs[1] })
        if (provider(prefs[2] as ProviderId)?.configured && modelOk(prefs[2] as ProviderId, prefs[3])) Object.assign(b, { provider: prefs[2], model: prefs[3] })
      }
      if (!b.model) {
        // the second panel starts on a different configured model when there is one
        const other = providers.value?.providers.flatMap((p) => (p.configured ? p.models.map((mm) => ({ p: p.id, m: mm.id })) : [])).find((x) => !(x.p === a.provider && x.m === a.model))
        Object.assign(b, other ? { provider: other.p, model: other.m } : { provider: a.provider, model: a.model })
      }
      panels.splice(0, panels.length, a, b)
    } else {
      panels.splice(0, panels.length, newPanel('anthropic', defaultModel('anthropic')))
    }
    savePrefs()
  }
  /** pick a provider + model for a panel; a different provider starts a new conversation there */
  function choose(p: Panel, prov: ProviderId, model: string) {
    if (!provider(prov)?.configured || !modelOk(prov, model)) return
    if (p.provider !== prov && p.conversationId) {
      p.conversationId = null
      p.messages = []
      p.events = []
    }
    p.provider = prov
    p.model = model
    savePrefs()
  }

  /* ---------- sending ---------- */
  function workspaceFor(items: ContextItem[]): { prefix: string; ws: ChatWorkspace | null; labels: string[] } {
    if (!items.length) return { prefix: '', ws: null, labels: [] }
    let used = 0
    const parts: string[] = []
    for (const c of items) {
      const room = CONTEXT_MAX - used
      if (room <= 200) break
      const body = c.body.length > room ? c.body.slice(0, room) + '…' : c.body
      used += body.length
      parts.push(`### ${c.kind === 'project' ? 'Project' : c.kind === 'task' ? 'Task' : 'Note'}: ${c.label}\n${body}`)
    }
    const ws: ChatWorkspace = {
      tasks: items.filter((c) => c.kind === 'task').map((c) => ({ title: c.label })),
      notes: items.filter((c) => c.kind === 'note').map((c) => ({ title: c.label })),
    }
    return { prefix: `Context I'm sharing from my Astra workspace:\n\n${parts.join('\n\n')}\n\n---\n\n`, ws, labels: items.map((c) => c.label) }
  }

  /** false when nothing was sent (the composer keeps the text) */
  async function send(text: string): Promise<boolean> {
    const body = text.trim()
    if (!body || busy.value || !available) return false
    if (attachments.value.some((a) => !a.id && !a.error)) {
      ui.toast('Wait for the attachments to finish uploading', 'hourglass_top')
      return false
    }
    const atts = attachments.value.filter((a) => a.id)
    const blind = atts.length ? panels.filter((p) => provider(p.provider)?.vision === false) : []
    if (blind.length) {
      ui.toast(`${blind.map((p) => modelName(p.provider, p.model)).join(' and ')} can’t read attachments here. Remove them or pick Claude.`, 'block')
      return false
    }
    const ctx = workspaceFor(context.value)
    attachments.value = []
    context.value = []
    await Promise.all(
      panels.map((p) =>
        runTurn(p, {
          shown: body,
          sent: ctx.prefix + body,
          ws: ctx.ws,
          labels: ctx.labels,
          attachments: atts.map((a) => ({ id: a.id!, name: a.name, kind: a.kind })),
          tools: mode.value === 'compare' ? 'none' : 'auto',
        }),
      ),
    )
    void loadList()
    return true
  }

  interface Turn {
    shown: string
    sent: string
    ws: ChatWorkspace | null
    labels: string[]
    attachments: { id: string; name: string; kind: string }[]
    tools: 'auto' | 'none'
  }
  const ev = (p: Panel, e: Omit<ActivityEvent, 'key' | 'at'>) => p.events.push({ key: uid('e'), at: Date.now(), ...e })

  async function runTurn(p: Panel, t: Turn) {
    p.messages.push({ key: uid('u'), id: null, role: 'user', content: t.shown, status: 'complete', attachments: t.attachments, context: t.labels })
    p.messages.push({ key: uid('a'), id: null, role: 'assistant', content: '', status: 'streaming', model: p.model, provider: p.provider, suggestions: [] })
    // the reactive copy (array items are proxied): mutate through it so the thread re-renders
    const a = p.messages[p.messages.length - 1]
    const ctrl = new AbortController()
    p.abort = ctrl
    p.busy = true
    p.turnId = crypto.randomUUID()
    p.events = []
    p.startedAt = Date.now()
    p.firstTokenAt = 0
    p.endedAt = 0
    p.activity = 'thinking'
    ev(p, { kind: 'sent', label: `Sent to ${modelName(p.provider, p.model)}` })
    const extended = providers.value?.discovered === true
    try {
      for await (const e of streamChat({
        message: t.sent,
        conversationId: p.conversationId,
        attachments: t.attachments.map((x) => x.id),
        workspace: t.ws,
        provider: extended ? p.provider : null,
        model: extended ? p.model : null,
        tools: extended ? t.tools : null,
        turnId: extended ? p.turnId : null,
        signal: ctrl.signal,
      })) {
        if (e.meta) {
          p.conversationId = e.meta.conversationId
          if (e.meta.model) a.model = e.meta.model
          ev(p, { kind: 'meta', label: 'Aureon accepted the request', detail: e.meta.model ?? undefined })
        } else if (e.text) {
          if (!p.firstTokenAt) {
            p.firstTokenAt = Date.now()
            ev(p, { kind: 'first-token', label: 'Answer started', ms: p.firstTokenAt - p.startedAt })
          }
          a.content += e.text
          p.activity = /```(?:html|svg|vue|jsx|tsx|react|mermaid)\b[^`]*$/.test(a.content) ? 'artifact' : 'streaming'
        } else if (e.tool) {
          p.activity = e.tool.status === 'running' ? (/search|web/i.test(e.tool.name) ? 'searching' : 'tools') : p.firstTokenAt ? 'streaming' : 'thinking'
          ev(p, { kind: 'tool', label: toolLabel(e.tool.name), status: e.tool.status, detail: e.tool.summary ?? undefined, ms: e.tool.latencyMs })
        } else if (e.suggestion) {
          a.suggestions = [...(a.suggestions ?? []), e.suggestion]
          ev(p, { kind: 'suggestion', label: `Suggested a ${e.suggestion.kind}` })
        } else if (e.approval) {
          ev(p, { kind: 'tool', label: 'Asked for your approval', detail: e.approval.summary, status: 'awaiting_approval' })
        } else if (e.done) {
          a.status = 'complete'
          if (e.done.text && e.done.text.length > a.content.length) a.content = e.done.text // missed deltas
          a.id = e.done.messageId
          a.usage = e.done.usage
          if (e.done.usage.model) a.model = e.done.usage.model
          p.activity = 'completed'
          ev(p, { kind: 'done', label: 'Done', ms: Date.now() - p.startedAt })
        } else if (e.cancelled) {
          a.status = 'cancelled'
          a.content = e.cancelled.text || a.content
          a.id = e.cancelled.messageId
          p.activity = 'cancelled'
          ev(p, { kind: 'cancelled', label: 'Stopped · the partial answer was saved' })
        } else if (e.error) {
          throw new ChatError(errorText(e.error.code), 200, e.error.code)
        }
      }
      if (a.status === 'streaming') {
        // the stream ended without done (connection dropped): keep what arrived, say so
        a.status = 'error'
        a.error = 'The connection closed before the answer finished.'
        p.activity = 'failed'
      }
    } catch (err) {
      if (ctrl.signal.aborted) {
        a.status = 'cancelled'
        if (!a.id) a.detached = true
        p.activity = 'cancelled'
        ev(p, { kind: 'cancelled', label: a.detached ? 'Stopped on screen' : 'Stopped' })
      } else {
        a.status = 'error'
        a.error = err instanceof ChatError ? err.message : (err as Error).message || 'The AI request failed.'
        p.activity = 'failed'
        ev(p, { kind: 'error', label: 'Failed', detail: a.error })
      }
    } finally {
      p.busy = false
      p.abort = null
      p.endedAt = Date.now()
      // the saved turn has server ids for every message (needed to edit or branch): read them back
      if (p.conversationId && a.status !== 'error') void syncIds(p)
    }
  }
  async function syncIds(p: Panel) {
    const id = p.conversationId
    if (!id) return
    try {
      const d = await aiWorkspace.conversation(id)
      if (p.conversationId !== id || p.busy) return
      const stored = d.messages.filter((m) => m.role === 'user' || m.role === 'assistant')
      // match from the end: the newest messages are the ones without ids
      for (let i = p.messages.length - 1, j = stored.length - 1; i >= 0 && j >= 0; i--, j--) {
        const m = p.messages[i]
        if (m.role !== stored[j].role) break
        if (m.id == null) m.id = stored[j].id
      }
    } catch {
      /* ids are only needed for edit / branch; those say so if missing */
    }
  }

  /** Stop the answer: Aureon cancels it (and saves the partial) when it can; otherwise only the screen stops. */
  async function stop(p: Panel) {
    if (!p.busy) return
    const turn = p.turnId
    if (turn && !missing.has('cancel') && providers.value?.discovered) {
      try {
        if (await aiWorkspace.cancel(turn)) return // the `cancelled` event ends the stream
      } catch {
        /* fall through: stop the display */
      }
    }
    p.abort?.abort()
  }
  function stopDisplay(p: Panel) {
    p.abort?.abort()
  }

  /** Send the last question again (after an error). */
  async function retry(p: Panel) {
    const lastUser = [...p.messages].reverse().find((m) => m.role === 'user')
    if (!lastUser || p.busy) return
    const i = p.messages.lastIndexOf(lastUser)
    p.messages.splice(i) // the failed pair goes; the server keeps its own record
    await runTurn(p, { shown: lastUser.content, sent: lastUser.content, ws: null, labels: [], attachments: lastUser.attachments ?? [], tools: mode.value === 'compare' ? 'none' : 'auto' })
    void loadList()
  }

  /**
   * Edit a question or regenerate an answer: history is never edited in place on Aureon, so the
   * conversation forks before that question into a new branch and the (edited) question is sent.
   */
  async function editAndResend(p: Panel, userMsg: UiMessage, text: string) {
    const body = text.trim()
    if (!body || p.busy || !p.conversationId) return
    if (userMsg.id == null) return void ui.toast('That message is still being saved · try again in a moment', 'hourglass_top')
    try {
      const fork = await aiWorkspace.fork(p.conversationId, userMsg.id, 'before')
      const i = p.messages.indexOf(userMsg)
      p.conversationId = fork.id
      p.messages = p.messages.slice(0, i)
      await runTurn(p, { shown: body, sent: body, ws: null, labels: [], attachments: userMsg.attachments ?? [], tools: mode.value === 'compare' ? 'none' : 'auto' })
      void loadList()
      ui.toast('Branched into a new conversation · the original is kept', 'call_split')
    } catch (e) {
      ui.toast((e as AiError).code === 'needs_update' ? NEEDS_UPDATE : (e as Error).message, 'error')
    }
  }
  function regenerate(p: Panel, answer: UiMessage) {
    const i = p.messages.indexOf(answer)
    const q0 = [...p.messages.slice(0, i)].reverse().find((m) => m.role === 'user')
    if (q0) return editAndResend(p, q0, q0.content)
  }
  /** A new conversation that continues from this message (the original stays as it is). */
  async function branchFrom(p: Panel, msg: UiMessage) {
    if (!p.conversationId || msg.id == null) return
    try {
      const fork = await aiWorkspace.fork(p.conversationId, msg.id, 'through')
      const i = p.messages.indexOf(msg)
      p.conversationId = fork.id
      p.messages = p.messages.slice(0, i + 1)
      void loadList()
      ui.toast('Branched · continue from here', 'call_split')
    } catch (e) {
      ui.toast((e as AiError).code === 'needs_update' ? NEEDS_UPDATE : (e as Error).message, 'error')
    }
  }

  /* ---------- history actions ---------- */
  async function rename(c: ConversationSummary, title: string) {
    const t = title.trim()
    if (!t || t === c.title) return
    try {
      const r = await aiWorkspace.updateConversation(c.id, { title: t })
      Object.assign(c, { title: r.title })
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function setArchived(c: ConversationSummary, on: boolean) {
    try {
      await aiWorkspace.updateConversation(c.id, { archived: on })
      list.value = list.value.filter((x) => x.id !== c.id)
      ui.toast(on ? `Archived “${c.title}”` : `“${c.title}” is back in your chats`, on ? 'archive' : 'unarchive', () => void setArchived(c, !on))
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function remove(c: ConversationSummary) {
    try {
      await aiWorkspace.deleteConversation(c.id)
      list.value = list.value.filter((x) => x.id !== c.id)
      total.value = Math.max(0, total.value - 1)
      if (panels[0].conversationId === c.id) newChat()
      ui.toast(`Deleted “${c.title}”`, 'delete')
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }

  /* ---------- attachments ---------- */
  const ATTACH_TYPES = /^(image\/(png|jpeg|webp|gif)|application\/pdf|text\/csv|text\/tab-separated-values|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/
  function attach(files: FileList | File[]) {
    for (const f of Array.from(files)) {
      if (attachments.value.length >= 5) return void ui.toast('Up to 5 attachments per message', 'attach_file')
      const ok = ATTACH_TYPES.test(f.type) || /\.(csv|tsv|xlsx|pdf|png|jpe?g|webp|gif)$/i.test(f.name)
      if (!ok) {
        ui.toast(`${f.name}: Aureon accepts images, PDFs and spreadsheets`, 'error')
        continue
      }
      if (f.size > 10 * 1024 * 1024) {
        ui.toast(`${f.name} is larger than 10 MB`, 'error')
        continue
      }
      const pa: PendingAttachment = reactive({
        key: uid('f'), name: f.name, kind: f.type.startsWith('image/') ? 'image' : f.type === 'application/pdf' ? 'pdf' : 'table',
        size: f.size, progress: 0, id: null, error: null, previewUrl: f.type.startsWith('image/') ? URL.createObjectURL(f) : null, abort: new AbortController(),
      })
      attachments.value = [...attachments.value, pa]
      aiWorkspace
        .attach(f, (x) => (pa.progress = x), pa.abort.signal)
        .then((r) => {
          pa.id = r.id
          pa.progress = 1
        })
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') pa.error = (e as Error).message
        })
    }
  }
  function unattach(key: string) {
    const a = attachments.value.find((x) => x.key === key)
    if (!a) return
    a.abort.abort()
    if (a.previewUrl) URL.revokeObjectURL(a.previewUrl)
    attachments.value = attachments.value.filter((x) => x.key !== key)
  }

  return {
    available, providers, providersError, list, total, q, archived, listLoading, listError, mode, panels, single, busy, context, attachments,
    init, loadProviders, loadList, open, newChat, setMode, choose, send, stop, retry, editAndResend, regenerate, branchFrom, rename, setArchived, remove, attach, unattach,
    provider, defaultModel, modelName, missing,
  }
})

const TOOL_WORDS: Record<string, string> = {
  suggest_task: 'Preparing a task', suggest_todo: 'Preparing a to-do', suggest_note: 'Preparing a note', suggest_reminder: 'Preparing a reminder', suggest_calendar_event: 'Preparing an event',
}
export const toolLabel = (n: string) => TOOL_WORDS[n] ?? n.replace(/_/g, ' ')
const CHAT_ERRORS: Record<string, string> = {
  budget_exceeded: 'This month’s AI budget is used up, so nothing was sent.',
  rate_limited: 'Too many AI requests right now. Wait a moment and try again.',
  upstream_error: 'The AI provider had an error. Try again in a moment.',
  timeout: 'The AI took too long to answer. Try again.',
  refused: 'The model declined to answer that.',
  provider_not_configured: 'That provider isn’t set up on this Aureon server.',
}
const errorText = (code: string) => CHAT_ERRORS[code] ?? 'The AI request failed.'
