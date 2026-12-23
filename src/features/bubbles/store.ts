import { mailApprove } from '@/features/v4/mail'
import { describeIntent, parseFitness } from '@/features/fitness/voice'
import { describePlacesIntent, parsePlaces, placesIntentChanges } from '@/features/places/voice'
import { useMockAdapters } from '@/api/client'
import { ChatError, chatErrorText, streamChat } from '@/services/aiChat'
import { speechSupported, startRecognition, speak, stopSpeaking, type Recognizer } from './speech'
import { voiceService } from '@/services/voice'
import { voiceRoute } from './voiceRoutes'
import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import type { BubbleState } from './types'
import { useActions } from '@/features/actions'
import { useWorkspace } from '@/stores/workspace'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useMail } from '@/stores/mail'
import { THEMES } from '@/theme/themes'
import { TODAY, addDays, fmtDate, fmtStamp, fmtTime, nowStamp, relDate } from '@/lib/date'
import { uid } from '@/lib/util'
import type { Reminder, Task } from '@/types'

export type VoiceLang = 'en' | 'te' | 'hi' | 'mx'
export interface VoiceMsg {
  key: string
  who: 'you' | 'bubbles'
  text: string
}
export interface VoiceProposal {
  items: { i: string; t: string; sub: string }[]
  run: () => void
}
/** Voice conversation with Bubbles (simulated until the voice backend is connected). */
export interface VoiceSession {
  st: BubbleState
  mode: 'expanded' | 'mini'
  muted: boolean
  speaker: boolean
  /** keyboard input shown */
  kb: boolean
  lang: VoiceLang
  msgs: VoiceMsg[]
  /** live transcription of what you're saying */
  partial: string
  proposal: VoiceProposal | null
  /** settings panel open */
  set: boolean
  /** expressions gallery open */
  gal: boolean
  /** position in the sample script */
  step: number
  input: string
  /** Aureon AI conversation this call continues (production) */
  convId?: string | null
}
export interface VoicePrefs {
  voice: string
  speed: number
  vol: number
  mode: 'continuous' | 'ptt'
  transcribe: boolean
  saveNotes: boolean
  wake: boolean
  privacy: boolean
}

/** Sample scripts the simulated microphone "hears", per language. */
export const SCR: Partial<Record<VoiceLang, string[]>> = {
  en: ['What tasks do I have today?', 'Move the trading task to tomorrow and remind me at 9 AM'],
  te: ['ఈ రోజు నాకు ఏ పనులు ఉన్నాయి?', 'ట్రేడింగ్ టాస్క్‌ని రేపటికి మార్చి, ఉదయం 9 గంటలకు గుర్తు చేయి'],
  mx: ['Today naaku enni tasks unnayi?', 'Trading task ni tomorrow ki move chesi, 9 AM ki remind cheyyi'],
}
/** Moods shown in the expressions gallery. */
export const BSTATES: BubbleState[] = ['idle', 'sleeping', 'listening', 'thinking', 'analyzing', 'speaking', 'suggestion', 'awaiting', 'happy', 'error', 'disconnected', 'interrupted']
export const STATE_LABEL: Record<BubbleState, string> = {
  idle: 'Ready', sleeping: 'Sleeping', listening: 'Listening…', thinking: 'Thinking…', analyzing: 'Analyzing…', speaking: 'Speaking',
  suggestion: 'Has a suggestion', awaiting: 'Waiting for your confirmation', happy: 'Done', error: 'Something went wrong',
  disconnected: 'Disconnected', interrupted: 'Interrupted', concerned: 'Concerned', shy: 'Shy',
}

/** A one-off reminder with the prototype's defaults. */
export function makeReminder(id: string, title: string, o: Partial<Reminder> = {}): Reminder {
  return {
    id, title, desc: '', date: TODAY, time: '09:00', priority: 'medium', notify: ['banner'], paused: false, done: false, doneAt: null,
    doneOcc: [], skip: [], over: {}, link: null, created: nowStamp(), ...o,
    rec: { freq: 'none', interval: 1, days: [], monthDay: null, unit: 'day', end: { type: 'never', date: '', count: 10 }, ...(o.rec || {}) },
  }
}

/**
 * "add a task to call the bank", "create task: review PR", "new task buy milk", "remind me to pay rent",
 * "task add cheyyi call the bank" (Telugu-English) → the task title; null when it isn't a create request.
 */
export function createTaskTitle(text: string): string | null {
  const s = text.trim().replace(/[.!?]+$/, '')
  const m =
    s.match(/^(?:please\s+)?(?:can you\s+)?(?:add|create|make|new|set up)\s+(?:a\s+|an\s+|one\s+)?(?:new\s+)?task\s*(?:to|for|called|named|:|-)?\s+(.+)$/i) ||
    s.match(/^(?:please\s+)?remind me to\s+(.+)$/i) ||
    s.match(/^(.+?)\s+(?:ani\s+)?(?:oka\s+)?task\s+(?:add|create)\s*(?:cheyyi|chey|cheyandi|cheyyandi)?$/i) ||
    s.match(/^task\s+(?:add|create)\s+(?:cheyyi|chey|cheyandi|cheyyandi)\s+(.+)$/i)
  const title = m?.[1]?.trim()
  return title && title.length > 1 ? title.charAt(0).toUpperCase() + title.slice(1) : null
}

export const useBubbles = defineStore('bubbles', () => {
  const voice = ref<VoiceSession | null>(null)
  /** production build: real speech + Claude; otherwise the scripted prototype */
  const live = !useMockAdapters()
  const vs = reactive<VoicePrefs>({ voice: 'Aria · warm', speed: 1, vol: 0.8, mode: 'continuous', transcribe: true, saveNotes: false, wake: false, privacy: true })

  let vT: ReturnType<typeof setInterval> | undefined
  let vT2: ReturnType<typeof setTimeout> | undefined
  let vT3: ReturnType<typeof setTimeout> | undefined

  function vUpd(p: Partial<VoiceSession>) {
    if (voice.value) voice.value = { ...voice.value, ...p }
  }

  function openVoice(mode: 'expanded' | 'mini' = 'expanded', listen = true) {
    if (!voice.value)
      voice.value = { mode, st: 'idle', muted: false, speaker: true, kb: !listen, lang: 'en', msgs: [], partial: '', proposal: null, set: false, gal: false, step: 0, input: '' }
    else vUpd({ mode })
    if (mode === 'expanded') useUi().open('voice')
    if (listen) setTimeout(() => vListen(), 400)
  }

  let rec: Recognizer | null = null
  /** Production: the browser's speech recognition; typing when the browser has none. */
  function vListenLive() {
    const v = voice.value
    if (!v) return
    if (!speechSupported()) {
      vUpd({ st: 'idle', partial: '', kb: true })
      return
    }
    stopSpeaking()
    rec?.stop()
    vUpd({ st: 'listening', partial: '' })
    rec = startRecognition(v.lang, {
      partial: (t) => voice.value && vUpd({ partial: t }),
      final: (t) => {
        rec = null
        if (voice.value && t.trim()) vUser(t.trim())
        else if (voice.value) vUpd({ st: 'idle', partial: '' })
      },
      error: (msg) => {
        rec = null
        if (voice.value) vUpd({ st: 'idle', partial: '', kb: true, msgs: [...voice.value.msgs, { key: uid('m'), who: 'bubbles', text: msg }] })
      },
    })
  }

  function vListen() {
    if (live) return vListenLive()
    const v = voice.value
    if (!v || useSettings().s.voiceConn === 'disconnected') return
    const sc = SCR[v.lang] || SCR.en!
    if (v.step >= sc.length) {
      vUpd({ st: 'idle', partial: '', kb: true })
      return
    }
    const text = sc[v.step]
    vUpd({ st: 'listening', partial: '' })
    let i = 0
    clearInterval(vT)
    vT = setInterval(() => {
      const v2 = voice.value
      if (!v2 || v2.st !== 'listening') {
        clearInterval(vT)
        return
      }
      i += 2
      if (i >= text.length) {
        clearInterval(vT)
        vUser(text)
        return
      }
      vUpd({ partial: text.slice(0, i) })
    }, 70)
  }

  function vUser(text: string) {
    const v = voice.value
    if (!v) return
    vUpd({ msgs: [...v.msgs, { key: uid('m'), who: 'you', text }], partial: '', st: 'thinking' })
    clearTimeout(vT2)
    vT2 = setTimeout(() => void vReplyLive(text), live ? 50 : 1100)
  }

  /**
   * Aureon mode: ask POST /api/v1/voice/intent first. It only ever returns a
   * navigation route (never an action); the five safe routes open the matching
   * dialog. Anything else falls through to the local assistant, which answers
   * about workspace data and turns changes into proposals you confirm.
   */
  async function vReplyLive(text: string) {
    if (!live) return vReply(text)
    let hit: { say: string; go: () => void } | null = null
    try {
      const r = await voiceService.intent(text.slice(0, 500))
      hit = r ? voiceRoute(r.route, r.note) : null
    } catch {
      hit = null
    }
    if (!hit) {
      // workspace actions stay local (they propose a change you confirm); anything else goes to Claude
      const local = intent(text)
      return local.fallback ? void vAiReply(text) : vReply(text, local)
    }
    const v = voice.value
    if (!v) return
    vUpd({ st: 'speaking', msgs: [...v.msgs, { key: uid('m'), who: 'bubbles', text: hit.say }], proposal: null })
    hit.go()
    clearTimeout(vT3)
    vT3 = setTimeout(() => {
      const v2 = voice.value
      if (v2 && v2.st === 'speaking') vUpd({ st: 'idle', step: v2.step + 1 })
    }, 1800)
  }

  function vReply(text: string, r = intent(text)) {
    const v = voice.value
    if (!v) return
    vUpd({ st: 'speaking', msgs: [...v.msgs, { key: uid('m'), who: 'bubbles', text: r.say }], proposal: r.proposal || null })
    clearTimeout(vT3)
    vT3 = setTimeout(
      () => {
        const v2 = voice.value
        if (!v2 || v2.st !== 'speaking') return
        vUpd({ st: r.proposal ? 'awaiting' : 'idle', step: v2.step + 1 })
        if (!r.proposal && !v2.kb)
          setTimeout(() => {
            const v3 = voice.value
            if (v3 && v3.st === 'idle') vListen()
          }, 900)
      },
      Math.min(6500, 1800 + r.say.length * 45),
    )
  }

  /** Move a task to another day (same as dragging it), with a log entry and toast. */
  function moveTask(t: Task, date: string) {
    const ws = useWorkspace()
    if (t.scheduled === date) return
    ws.updTask(t.id, { scheduled: date })
    ws.addLog('task_moved', t.title, { k: 'task', id: t.id }, fmtDate(t.scheduled) + (t.time ? ' ' + fmtTime(t.time) : '') + ' → ' + fmtDate(date) + (t.time ? ' ' + fmtTime(t.time) : ''))
    useUi().toast('Moved to ' + relDate(date) + (t.time ? ', ' + fmtTime(t.time) : ''), 'drag_pan')
  }

  /** Approve a pending Gmail suggestion through the Gmail feature (same follow-ups as the inbox). */
  function approveMail(id: string) {
    mailApprove(id, true)
  }

  /** Simulated intent handling. Anything that changes data comes back as a proposal you confirm. */
  function intent(text: string): { say: string; proposal?: VoiceProposal; fallback?: boolean } {
    const ws = useWorkspace()
    const ui = useUi()
    const t = text.toLowerCase()
    const lang = voice.value?.lang || 'en'
    const open = ws.tasks.filter((x) => x.scheduled === TODAY && !x.done)
    const aq = open.filter((x) => x.tags.includes('aquakart')).length
    const dev = open.filter((x) => x.tags.includes('development')).length
    const trade = ws.tasks.find((x) => x.tags.includes('trading') && !x.done && x.scheduled <= TODAY)
    const mp = useMail().suggestions.filter((m) => m.status === 'pending')
    const m1 = mp.find((m) => m.id === 'm1')
    const m2 = mp.find((m) => m.id === 'm2')

    if (/mail|email|inbox|requirement|payment/.test(t)) {
      if (!useMail().supported) return { say: 'Gmail isn’t connected yet · Aureon doesn’t have a Gmail agent, so I can’t read your mail.' }
      if (!mp.length) return { say: 'Nothing in Gmail needs your attention right now.' }
      const kinds = mp.map((m) => m.kind.toLowerCase())
      const n = mp.length + ' email' + (mp.length > 1 ? 's' : '')
      if (!(m1 || m2)) return { say: 'I found ' + n + ' to review: ' + kinds.join(', ') + '. Open Gmail Intelligence to decide.' }
      return {
        say:
          'I found ' + n + ' that may need your attention: ' + kinds.join(', ') + '. Shall I ' +
          (m2 ? 'create a task for the development requirements' : '') + (m1 && m2 ? ' and ' : '') + (m1 ? 'remind you about the payment' : '') + '?',
        proposal: {
          items: [
            ...(m2 ? [{ i: 'add_task', t: 'New task · ' + m2.title, sub: relDate(m2.date) + ' · from ' + m2.from }] : []),
            ...(m1 ? [{ i: 'notification_add', t: 'Reminder · ' + m1.title, sub: relDate(m1.date) + ', ' + fmtTime(m1.time) + ' · from ' + m1.from }] : []),
          ],
          run: () => {
            if (m2) approveMail('m2')
            if (m1) approveMail('m1')
            ws.addLog('voice', 'Approved email suggestions by voice', null, 'Gmail agent · you confirmed')
          },
        },
      }
    }
    if (/move|మార్చ/.test(t) && trade) {
      const tm = addDays(TODAY, 1)
      return {
        say:
          lang === 'te' ? `“${trade.title}” ని రేపటికి మార్చి, ఉదయం 9 గంటలకు రిమైండర్ పెట్టమంటారా?`
          : lang === 'mx' ? `“${trade.title}” ni tomorrow ki move chesi, 9 AM reminder pettana?`
          : `Shall I move “${trade.title}” to tomorrow and create a 9 AM reminder?`,
        proposal: {
          items: [
            { i: 'event_upcoming', t: 'Move “' + trade.title + '”', sub: relDate(trade.scheduled) + ' → Tomorrow · start date unchanged' },
            { i: 'notification_add', t: 'Create reminder', sub: 'Tomorrow, 9am · linked to the task' },
          ],
          run: () => {
            moveTask(trade, tm)
            const id = uid('r')
            ws.reminders = [...ws.reminders, makeReminder(id, trade.title, { date: tm, time: '09:00', link: { k: 'task', id: trade.id } })]
            ws.updTask(trade.id, { remId: id })
            ws.addLog('voice', 'Moved “' + trade.title + '” to tomorrow and added a 9am reminder', { k: 'task', id: trade.id }, 'Confirmed in voice conversation')
          },
        },
      }
    }
    // places & trips: deterministic (features/places/voice.ts); it only answers phrases about
    // places, trips or travel, so it runs before task creation ("add this place to my trip")
    const pi = parsePlaces(text)
    if (pi) {
      const go = () => import('@/features/places/voiceActions').then((m) => m.runPlacesIntent(pi)).then((msg) => ui.toast(msg, 'travel_explore'))
      if (!placesIntentChanges(pi)) {
        void go()
        return { say: describePlacesIntent(pi) + '.' }
      }
      return { say: describePlacesIntent(pi) + '?', proposal: { items: [{ i: 'luggage', t: 'Trip', sub: describePlacesIntent(pi) }], run: () => void go() } }
    }
    // creating a task comes before the "how many tasks" answer, which also matches the word "task"
    const title = createTaskTitle(text)
    if (title)
      return {
        say: `Add “${title}” to ${relDate(ui.selDate)}?`,
        proposal: { items: [{ i: 'add_task', t: 'New task', sub: title + ' · ' + relDate(ui.selDate) }], run: () => useActions().quickAdd(title) },
      }
    // fitness: deterministic workout commands (features/fitness/voice.ts); no AI
    const fi = parseFitness(text)
    if (fi) {
      const go = () => import('@/features/fitness/voiceActions').then((m) => m.runFitnessIntent(fi)).then((msg) => ui.toast(msg, 'fitness_center'))
      const changes = fi.intent === 'log_reps' || fi.intent === 'log_set' || fi.intent === 'start_workout' || fi.intent === 'complete_workout'
      if (!changes) {
        void go()
        return { say: describeIntent(fi) + '.' }
      }
      return { say: describeIntent(fi) + '?', proposal: { items: [{ i: 'fitness_center', t: 'Fitness', sub: describeIntent(fi) }], run: () => void go() } }
    }
    if (/task|పని|tasks/.test(t))
      return {
        say:
          lang === 'te' ? `మీకు ఈ రోజు ${open.length} పనులు ఉన్నాయి. అందులో ${aq} AquaKart, ${dev} డెవలప్‌మెంట్ పనులు.`
          : lang === 'mx' ? `Meeku today ${open.length} tasks unnayi, andulo ${aq} AquaKart tasks, ${dev} development tasks.`
          : `You have ${open.length} open tasks today, including ${aq} AquaKart tasks and ${dev} development tasks.`,
      }
    const th = Object.keys(THEMES).find((k) => t.includes(THEMES[k].name.toLowerCase()))
    if (/theme/.test(t) && th)
      return {
        say: `Switch the theme to ${THEMES[th].name}?`,
        proposal: { items: [{ i: 'palette', t: 'Change theme', sub: THEMES[th].name }], run: () => useTheme().patch({ id: th, auto: false }) },
      }
    return { fallback: true, say: 'I can read today’s tasks, check emails that need attention, move a task with a reminder, add a task, change the theme, or run your workout (“start my workout”, “log 12 reps”, “rest 60”).' }
  }

  /**
   * Production: ask Claude through POST /api/ai/chat and stream the answer into the
   * conversation. The call continues one server conversation. Writes Claude proposes
   * become approvals in the inbox; nothing is changed here.
   */
  let chatAbort: AbortController | null = null
  async function vAiReply(text: string) {
    const v = voice.value
    if (!v) return
    const key = uid('m')
    const set = (t: string) => {
      const cur = voice.value
      if (cur) vUpd({ msgs: cur.msgs.map((m) => (m.key === key ? { ...m, text: t } : m)) })
    }
    vUpd({ st: 'thinking', proposal: null, msgs: [...v.msgs, { key, who: 'bubbles', text: '…' }] })
    chatAbort?.abort()
    chatAbort = new AbortController()
    let acc = ''
    let note = ''
    try {
      for await (const ev of streamChat({ message: text, conversationId: v.convId ?? null, signal: chatAbort.signal })) {
        if (!voice.value) return
        if (ev.meta) vUpd({ convId: ev.meta.conversationId || null })
        if (ev.text) {
          acc += ev.text
          set(acc + note)
          if (voice.value.st !== 'speaking') vUpd({ st: 'speaking' })
        }
        if (ev.tool && !acc) set('Working on it · ' + ev.tool.name.replace(/_/g, ' ') + '…')
        if (ev.approval) {
          note += `\n\nWaiting for your approval in the inbox: ${ev.approval.summary}`
          set(acc + note)
          void import('@/stores/aureon').then((m) => m.useAureon().loadApprovals())
        }
        if (ev.done) {
          if (!acc && ev.done.text) acc = ev.done.text
          set((acc || 'Done.') + note)
          vUpd({ convId: ev.done.conversationId || voice.value.convId || null })
        }
        if (ev.error) {
          acc = chatErrorText(ev.error.code)
          set(acc)
          vUpd({ st: 'error' })
          return
        }
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      if (e instanceof ChatError && e.code === 'not_found') vUpd({ convId: null })
      set(e instanceof ChatError ? e.message : 'I couldn’t reach Aureon. Check your connection and try again.')
      vUpd({ st: 'error' })
      return
    }
    useWorkspace().addLog('voice', 'Asked Bubbles', null, 'Answered by Claude via Aureon')
    const after = () => {
      const v2 = voice.value
      if (!v2 || v2.st !== 'speaking') return
      vUpd({ st: 'idle', step: v2.step + 1 })
      if (!v2.kb && vs.mode === 'continuous') setTimeout(() => voice.value?.st === 'idle' && vListen(), 700)
    }
    if (voice.value?.speaker && !voice.value.muted && vs.vol > 0) speak(acc, voice.value.lang, vs.speed, vs.vol, after)
    else setTimeout(after, 600)
  }

  function vConfirm(ok: boolean) {
    const v = voice.value
    if (!v || !v.proposal) return
    if (ok) {
      v.proposal.run()
      const done = v.lang === 'te' ? 'అయిపోయింది! రెండు మార్పులు సేవ్ అయ్యాయి.' : v.lang === 'mx' ? 'Done! Rendu changes save ayyayi.' : 'Done. Both changes are saved.'
      vUpd({ proposal: null, st: 'happy', msgs: [...v.msgs, { key: uid('m'), who: 'bubbles', text: done }] })
      setTimeout(() => {
        if (voice.value?.st === 'happy') vUpd({ st: 'idle' })
      }, 2400)
    } else vUpd({ proposal: null, st: 'idle', msgs: [...v.msgs, { key: uid('m'), who: 'bubbles', text: 'Okay, nothing changed.' }] })
  }

  function vEnd() {
    rec?.abort()
    rec = null
    chatAbort?.abort()
    stopSpeaking()
    clearInterval(vT)
    clearTimeout(vT2)
    clearTimeout(vT3)
    voice.value = null
    useUi().close('voice')
  }
  function vMin() {
    vUpd({ mode: 'mini' })
    useUi().close('voice')
  }
  function vExpand() {
    vUpd({ mode: 'expanded' })
    useUi().open('voice')
  }
  /** Main mic button: start listening, stop, or interrupt Bubbles. */
  function vMic() {
    const v = voice.value
    if (!v) return
    if (v.st === 'listening') {
      clearInterval(vT)
      if (rec) rec.stop()
      else vUpd({ st: 'idle', partial: '' })
    } else if (v.st === 'speaking') {
      stopSpeaking()
      clearTimeout(vT3)
      vUpd({ st: 'interrupted' })
      setTimeout(() => vListen(), 800)
    } else vListen()
  }
  /** Interrupt from the voice backend (barge-in). */
  function vInterrupt() {
    const v = voice.value
    if (v && v.st === 'speaking') {
      clearTimeout(vT3)
      vUpd({ st: 'interrupted' })
      setTimeout(() => {
        if (voice.value?.st === 'interrupted') vUpd({ st: 'listening' })
      }, 500)
    }
  }
  function vSend() {
    const v = voice.value
    const t = (v?.input || '').trim()
    if (!t) return
    vUpd({ input: '' })
    vUser(t)
  }
  /** Save the conversation as a Markdown note, open it, and minimise the call. */
  function saveConv() {
    const v = voice.value
    const ui = useUi()
    if (!v || !v.msgs.length) {
      ui.toast('Nothing to save yet', 'info')
      return
    }
    const ws = useWorkspace()
    const id = uid('n')
    const now = nowStamp()
    const md =
      '# Conversation with Bubbles\n\n_' + fmtStamp(now) + (live ? ' · Claude via Aureon_\n\n' : ' · simulated session_\n\n') +
      v.msgs.map((m) => `**${m.who === 'you' ? 'You' : 'Bubbles'}:** ${m.text}`).join('\n\n') + '\n'
    const title = 'Bubbles conversation · ' + fmtDate(TODAY)
    ws.notes = [{ id, kind: 'md', md, versions: [], consolidated: null, title, body: '', check: [], tags: [], pinned: false, files: [], created: now, updated: now }, ...ws.notes]
    ws.addLog('note_created', title, { k: 'note', id })
    useActions().openNote(id)
    vMin()
  }

  return { voice, vs, vUpd, openVoice, vListen, vUser, vReply, intent, vConfirm, vEnd, vMin, vExpand, vMic, vInterrupt, vSend, saveConv }
})
