/**
 * The Talking Mentor (docs/learning-api.md, "Mentor"). Text or voice in, a streamed answer out,
 * spoken sentence by sentence when voice answers are on. Every step is a real activity entry the
 * orb shows: recording (listening), Whisper on Aureon (understanding), the request (processing),
 * the streamed answer (explaining), speech (speaking), the next turn in continuous mode (waiting).
 *
 * - Mentor mode teaches; Practice mode asks Aureon for one hint at a chosen level (never the full
 *   solution); Exam mode gives no help (the composer is off and Aureon refuses too).
 * - Interrupting (Stop, Esc, or pressing the mic) stops speech and aborts the request, which
 *   cancels the model call on Aureon.
 * - Continuous conversation is explicit: the person turns it on; the mic is open only while the
 *   orb says "Listening", never while the mentor speaks; a pause of about 1.4 s ends a question.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { csrfToken } from '@/api/client'
import { sseFrames } from '@/services/aiChat'
import { aiWorkspace } from '@/services/aiWorkspace'
import { createRecorder, recordingSupported } from '@/features/audio/recorder'
import type { OrbActivity } from '@/components/ui/ThinkingOrb.vue'
import { begin, finish, orbState, step, type ActivityEntry } from './activity'
import { createSpeaker, loadVoices, synthSupported, voicesFor, type VoiceInfo, type VoiceLang } from './speech'
import { learningServer, NEEDS_LEARNING } from './api'
import { useLearning } from './store'

export type MentorMode = 'mentor' | 'practice' | 'exam'
export interface MentorContext {
  concept: string
  code: string
  language: string
  selected_lines: string
  console: string
  lesson: string
  /** a part of a visual lesson the person selected, and the ids the mentor may point at */
  selected_part: string
  parts: string[]
}
export interface Marker {
  kind: 'line' | 'lines' | 'part'
  ref: string
}
export interface MentorTurn {
  id: number
  role: 'user' | 'assistant'
  text: string
  /** how a spoken question was turned into text */
  heard?: 'whisper' | 'browser' | null
  markers: Marker[]
  invocation?: { provider: string | null; model: string | null; input_tokens: number | null; output_tokens: number | null; cost_usd: number | null; duration_ms: number | null } | null
  error?: string | null
  streaming?: boolean
  mode: MentorMode
}
export interface AiStatus {
  enabled_globally: boolean
  allowed: boolean
  configured: boolean
  provider: string | null
  model: string | null
  budget: { spent_usd: number; limit_usd: number }
}

const MESSAGES: Record<string, string> = {
  exam_mode: 'No help during an assessment. Feedback comes after you submit.',
  consent_required: 'Turn on “Allow AI assistance in Learning” in Learning settings first.',
  learning_ai_disabled: 'The Learning mentor is turned off on this Aureon server (LEARNING_AI_ENABLED).',
  ai_not_configured: 'No AI provider is set up on this Aureon server.',
  learning_model_not_configured: 'No model is set for the Learning mentor on this Aureon server.',
  ai_paused: 'The Learning mentor is paused by an admin.',
  budget_exceeded: 'The Learning AI budget is used up (or not set: LEARNING_AI_BUDGET_USD), so nothing was sent.',
  rate_limited: 'Too many questions in a minute. Wait a moment.',
  needs_update: NEEDS_LEARNING,
}
export const mentorMessage = (code: string | null, fallback: string) => (code && MESSAGES[code]) || fallback

const MARK = /\[\[(line|lines|part):([A-Za-z0-9_.:-]{1,64})\]\]/g
export const parseMarkers = (text: string): Marker[] => [...text.matchAll(MARK)].map((m) => ({ kind: m[1] as Marker['kind'], ref: m[2] }))
export type Segment = { t: 'text'; text: string } | { t: 'code'; text: string; lang: string } | { t: 'mark'; m: Marker }
/** An answer as text, fenced code blocks (also one still streaming) and inline markers. */
export function segments(text: string): Segment[] {
  const out: Segment[] = []
  const fence = /```([A-Za-z0-9_+-]*)[^\n]*\n?([\s\S]*?)(```|$)/g
  let last = 0
  const pushText = (s: string) => {
    let i = 0
    for (const m of s.matchAll(MARK)) {
      if (m.index! > i) out.push({ t: 'text', text: s.slice(i, m.index) })
      out.push({ t: 'mark', m: { kind: m[1] as Marker['kind'], ref: m[2] } })
      i = m.index! + m[0].length
    }
    if (i < s.length) out.push({ t: 'text', text: s.slice(i) })
  }
  for (const m of text.matchAll(fence)) {
    if (m.index! > last) pushText(text.slice(last, m.index))
    out.push({ t: 'code', lang: m[1] || '', text: m[2].replace(/\n$/, '') })
    last = m.index! + m[0].length
  }
  if (last < text.length) pushText(text.slice(last))
  return out.map((x) => (x.t === 'text' ? { ...x, text: x.text.replace(/^\n+|\n+$/g, '') } : x)).filter((x) => x.t !== 'text' || x.text)
}
export const stripMarkers = (text: string) => text.replace(MARK, (_, k: string, r: string) => (k === 'part' ? `‹${r}›` : `‹line ${r}›`))

/** a pause this long (ms) after speech ends a spoken question in continuous mode */
export const SILENCE_MS = 1400
/** input level that counts as speech */
export const SPEECH_LEVEL = 0.06

let seq = 0

export const useMentor = defineStore('learningMentor', () => {
  const L = useLearning()
  const turns = ref<MentorTurn[]>([])
  const mode = ref<MentorMode>('mentor')
  const hintLevel = ref(1)
  const ctx = reactive<MentorContext>({ concept: '', code: '', language: 'javascript', selected_lines: '', console: '', lesson: '', selected_part: '', parts: [] })
  const status = ref<AiStatus | null>(null)
  const statusError = ref('')
  const busy = ref(false)
  const speakAnswers = ref(true)
  const continuous = ref(false)
  const phase = ref<'idle' | 'recording' | 'transcribing' | 'waiting'>('idle')
  const voices = ref<VoiceInfo[]>([])
  const speaker = createSpeaker()
  const rec = createRecorder(() => lang.value)
  const lang = computed<VoiceLang>(() => L.prefs?.mentor_language ?? 'en')
  const voiceName = computed(() => L.prefs?.voice?.[lang.value] ?? null)
  const canSpeak = computed(() => synthSupported() && voices.value.length > 0)
  const canListen = recordingSupported()
  let abort: AbortController | null = null
  let entry: ActivityEntry | null = null

  /** why the mentor can't answer right now (null = it can) */
  const blocked = computed<string | null>(() => {
    if (mode.value === 'exam') return MESSAGES.exam_mode
    const s = status.value
    if (!s) return statusError.value || 'Checking whether the mentor is available on Aureon…'
    if (!s.enabled_globally) return MESSAGES.learning_ai_disabled
    if (!s.allowed) return MESSAGES.consent_required
    if (!s.configured) return MESSAGES.ai_not_configured
    if (!s.model) return MESSAGES.learning_model_not_configured
    return null
  })

  const orb = computed<OrbActivity>(() => {
    if (phase.value === 'recording') return 'listening'
    if (phase.value === 'transcribing') return 'understanding'
    if (speaker.st.speaking) return 'speaking'
    if (busy.value) return orbState.value
    if (phase.value === 'waiting') return 'waiting'
    return orbState.value
  })

  async function loadStatus() {
    try {
      const r = await fetch('/api/v1/learning/ai/status', { credentials: 'include' })
      if (r.status === 404 || r.status === 405) {
        learningServer.missing = true
        statusError.value = NEEDS_LEARNING
        return
      }
      if (!r.ok) throw new Error(`Aureon answered HTTP ${r.status}`)
      status.value = (await r.json()) as AiStatus
      statusError.value = ''
    } catch (e) {
      statusError.value = (e as Error).message
    }
  }
  async function loadVoiceList() {
    const all = await loadVoices()
    voices.value = voicesFor(lang.value, all)
  }
  watch(lang, () => void loadVoiceList())

  function interrupt() {
    speaker.stop()
    abort?.abort()
    if (phase.value === 'recording') rec.cancel()
    if (phase.value !== 'idle') phase.value = 'idle'
    continuousStop()
  }

  async function ask(message: string, o: { heard?: MentorTurn['heard'] } = {}) {
    const text = message.trim()
    if (!text || busy.value || blocked.value) return
    speaker.stop()
    const history = turns.value.filter((t) => !t.error && t.text).slice(-12).map((t) => ({ role: t.role, text: t.text }))
    turns.value.push({ id: ++seq, role: 'user', text, heard: o.heard ?? null, markers: [], mode: mode.value })
    const ans = reactive<MentorTurn>({ id: ++seq, role: 'assistant', text: '', markers: [], streaming: true, mode: mode.value })
    turns.value.push(ans)
    busy.value = true
    const purpose = mode.value === 'practice' ? `Hint (level ${hintLevel.value})` : 'Mentor answer'
    entry = begin(purpose, { reason: mode.value === 'practice' ? 'You asked for a hint while practising' : 'You asked the mentor to explain' + (o.heard ? ' by voice' : ''), ai: true })
    step(entry, 'Question sent to Aureon (lesson context included)')
    abort = new AbortController()
    if (speakAnswers.value && canSpeak.value) speaker.begin(lang.value, voiceName.value, () => continuousNext())
    const context = Object.fromEntries(Object.entries({ ...ctx }).filter(([, v]) => (Array.isArray(v) ? v.length : v)))
    let ok = false
    try {
      const t = csrfToken()
      const r = await fetch('/api/v1/learning/mentor', {
        method: 'POST',
        credentials: 'include',
        signal: abort.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(t ? { 'X-CSRF-Token': t } : {}) },
        body: JSON.stringify({ message: text, mode: mode.value, language: lang.value, hint_level: hintLevel.value, context, history, voice: !!o.heard }),
      })
      if (!r.ok || !r.body) {
        let code: string | null = null
        let msg = `Aureon answered HTTP ${r.status}`
        try {
          const d = (await r.json()) as { detail?: { code?: string; message?: string } | string }
          if (d.detail === 'Not Found') code = 'needs_update'
          else if (typeof d.detail === 'object') ((code = d.detail.code ?? null), (msg = d.detail.message ?? msg))
        } catch {
          /* not JSON */
        }
        throw Object.assign(new Error(mentorMessage(code, msg)), { code })
      }
      for await (const f of sseFrames(r.body)) {
        let d: Record<string, unknown> = {}
        try {
          d = JSON.parse(f.data) as Record<string, unknown>
        } catch {
          continue
        }
        if (f.event === 'start') {
          entry.provider = (d.provider as string) ?? null
          entry.model = (d.model as string) ?? null
          step(entry, `Answering with ${[d.provider, d.model].filter(Boolean).join(' · ')}`, 'explaining')
        } else if (f.event === 'text' && typeof d.delta === 'string') {
          ans.text += d.delta
          if (speakAnswers.value && canSpeak.value) speaker.feed(d.delta)
        } else if (f.event === 'done') {
          const inv = (d.invocation ?? {}) as NonNullable<MentorTurn['invocation']>
          ans.invocation = inv
          ans.markers = parseMarkers(ans.text)
          entry.tokens = { input: inv.input_tokens ?? null, output: inv.output_tokens ?? null }
          step(entry, `Answer complete${inv.input_tokens != null ? ` · ${inv.input_tokens} in / ${inv.output_tokens} out tokens` : ''}`)
          ok = true
        } else if (f.event === 'error') {
          throw Object.assign(new Error(mentorMessage((d.code as string) ?? null, (d.message as string) || 'The mentor request failed')), { code: d.code })
        }
      }
      if (!ok) throw new Error('The answer was cut off.')
      finish(entry, true)
    } catch (e) {
      const aborted = (e as Error).name === 'AbortError'
      ans.error = aborted ? 'Stopped.' : (e as Error).message
      if (entry.endedAt === null) finish(entry, false, aborted ? 'Stopped by you' : (e as Error).message)
      speaker.stop()
      if ((e as { code?: string }).code === 'consent_required' || (e as { code?: string }).code === 'learning_ai_disabled') void loadStatus()
    } finally {
      ans.streaming = false
      busy.value = false
      abort = null
      if (ok && speakAnswers.value && canSpeak.value) speaker.flush()
      else if (ok) continuousNext()
    }
  }

  /* ---- voice input ---- */
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let heardSpeech = false
  let stopWatch: (() => void) | null = null

  async function listenStart() {
    if (!canListen || blocked.value) return
    speaker.stop()
    abort?.abort()
    heardSpeech = false
    await rec.start()
    if (rec.r.status !== 'recording') {
      phase.value = 'idle'
      return
    }
    phase.value = 'recording'
    if (continuous.value) {
      stopWatch?.()
      stopWatch = watch(
        () => rec.r.level,
        (lv) => {
          if (lv > SPEECH_LEVEL) {
            heardSpeech = true
            clearTimeout(silenceTimer)
            silenceTimer = undefined
          } else if (heardSpeech && !silenceTimer) {
            silenceTimer = setTimeout(() => void listenEnd(), SILENCE_MS)
          }
        },
      )
    }
  }
  async function listenEnd() {
    clearTimeout(silenceTimer)
    silenceTimer = undefined
    stopWatch?.()
    stopWatch = null
    if (phase.value !== 'recording') return
    rec.stop()
    await new Promise((r) => setTimeout(r, 60)) // the recorder's last chunk
    const browserText = (rec.r.text + ' ' + rec.r.interim).trim()
    const blob = rec.r.blob
    if (!blob || blob.size < 800) {
      phase.value = continuous.value ? 'waiting' : 'idle'
      rec.reset()
      if (continuous.value) void listenStart()
      return
    }
    phase.value = 'transcribing'
    const e = begin('Transcribe your question', { reason: 'Speech to text on Aureon’s own Whisper (no AI provider)', state: 'understanding' })
    step(e, 'Audio sent to Aureon')
    let text = ''
    let heard: MentorTurn['heard'] = 'whisper'
    try {
      const t = await aiWorkspace.transcribe(blob, 'question.webm', lang.value)
      text = t.text.trim()
      step(e, text ? 'Text received' : 'No speech found')
      finish(e, true)
    } catch (err) {
      if (browserText) {
        text = browserText
        heard = 'browser'
        step(e, 'Aureon could not transcribe; using the browser’s live recognition')
        finish(e, true)
      } else finish(e, false, (err as Error).message)
    }
    rec.reset()
    phase.value = 'idle'
    if (text) await ask(text, { heard })
    else if (continuous.value) continuousNext()
  }
  function continuousNext() {
    if (!continuous.value || busy.value || speaker.st.speaking) return
    phase.value = 'waiting'
    setTimeout(() => continuous.value && phase.value === 'waiting' && void listenStart(), 350)
  }
  function continuousStart() {
    if (!canListen || blocked.value) return
    continuous.value = true
    void listenStart()
  }
  function continuousStop() {
    continuous.value = false
    clearTimeout(silenceTimer)
    stopWatch?.()
    stopWatch = null
    if (phase.value === 'recording') rec.cancel()
    phase.value = 'idle'
  }
  /** open the mentor on what a visual lesson shows (the person then asks; nothing is sent yet) */
  function fromLesson(o: { concept: string; code: string; language: string; lesson: string; part: string | null; parts: string[] }) {
    Object.assign(ctx, { concept: o.concept, code: o.code, language: o.language, lesson: o.lesson, selected_part: o.part ?? '', parts: o.parts, selected_lines: '', console: '' })
  }
  function clear() {
    interrupt()
    turns.value = []
  }

  return {
    turns, mode, hintLevel, ctx, status, statusError, busy, speakAnswers, continuous, phase, voices, speaker, rec, lang, voiceName,
    canSpeak, canListen, blocked, orb, loadStatus, loadVoiceList, ask, interrupt, listenStart, listenEnd, continuousStart, continuousStop, clear, fromLesson,
  }
})
