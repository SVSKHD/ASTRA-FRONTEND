/**
 * Browser speech for Bubbles in production: recognition (Web Speech API, where the
 * browser has it) and spoken replies (speechSynthesis). Aureon has no speech
 * endpoints, so audio never leaves the browser except through the browser's own
 * recognition service.
 */
import type { VoiceLang } from './store'

const LANG: Record<string, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', mx: 'en-IN' }

type RecognitionCtor = new () => {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
const ctor = (): RecognitionCtor | null => {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}
export const speechSupported = () => !!ctor()

export interface Recognizer {
  stop(): void
  abort(): void
}
const ERR: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in the browser, or type instead.',
  'service-not-allowed': 'Speech recognition isn’t allowed in this browser. Type instead.',
  'no-speech': 'I didn’t hear anything. Tap the mic and try again.',
  network: 'Speech recognition needs a connection. Type instead.',
  'audio-capture': 'No microphone was found. Type instead.',
}

/**
 * Listen; partial transcripts while speaking, the final one at the end. `continuous` keeps
 * listening across pauses (dictation) until stop(); the browser's own end-on-silence restarts.
 */
export function startRecognition(
  lang: VoiceLang | string,
  on: { partial: (t: string) => void; final: (t: string) => void; error: (msg: string) => void },
  opts: { continuous?: boolean } = {},
): Recognizer | null {
  const C = ctor()
  if (!C) return null
  const r = new C()
  r.lang = LANG[lang] || 'en-IN'
  r.interimResults = true
  r.continuous = !!opts.continuous
  let text = ''
  let failed = false
  let stopped = false
  r.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]
      if (res.isFinal) text += res[0].transcript
      else interim += res[0].transcript
    }
    on.partial((text + interim).trim())
  }
  r.onerror = (e) => {
    if (e.error === 'aborted') return
    // dictation: a silent stretch isn't an error
    if (e.error === 'no-speech' && opts.continuous && !stopped) return
    failed = true
    on.error(ERR[e.error] || 'Speech recognition stopped. Type instead.')
  }
  r.onend = () => {
    if (failed) return
    // dictation: the browser ends a session on silence; keep listening until told to stop
    if (opts.continuous && !stopped) {
      text = text && !/\s$/.test(text) ? text + ' ' : text
      try {
        return r.start()
      } catch {
        /* fall through to final */
      }
    }
    on.final(text)
  }
  try {
    r.start()
  } catch {
    on.error('Speech recognition couldn’t start. Type instead.')
    return null
  }
  return {
    stop: () => {
      stopped = true
      r.stop()
    },
    abort: () => {
      stopped = true
      r.abort()
    },
  }
}

/** Read a reply aloud; calls done when finished (or at once if the browser can't speak). */
export function speak(text: string, lang: VoiceLang | string, rate: number, volume: number, done: () => void) {
  const synth = globalThis.speechSynthesis
  if (!synth || !text.trim() || typeof SpeechSynthesisUtterance === 'undefined') return void setTimeout(done, 400)
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text.replace(/[*_`#>]/g, '').slice(0, 1200))
  u.lang = LANG[lang] || 'en-IN'
  u.rate = Math.max(0.5, Math.min(2, rate || 1))
  u.volume = Math.max(0, Math.min(1, volume))
  u.onend = done
  u.onerror = done
  synth.speak(u)
}
export const stopSpeaking = () => globalThis.speechSynthesis?.cancel()
