/**
 * Spoken answers through the browser's own speech synthesis (no server, no paid service).
 * Text arrives while the mentor streams; whole sentences are spoken as soon as they are complete,
 * so speech starts before the answer ends. stop() interrupts at once. Code, markers and Markdown
 * are not read aloud ("code on screen"). Voices are the device's: a language with no voice (often
 * Telugu) is reported as unavailable, never faked with another language's voice.
 */
import { reactive } from 'vue'

export type VoiceLang = 'en' | 'te'
export const synthSupported = () => typeof globalThis.speechSynthesis !== 'undefined' && typeof globalThis.SpeechSynthesisUtterance !== 'undefined'

export interface VoiceInfo {
  name: string
  lang: string
  local: boolean
}

/** the device's voices for a language (te → te-IN; en → any English), best first */
export function voicesFor(lang: VoiceLang, all: SpeechSynthesisVoice[] = synthSupported() ? speechSynthesis.getVoices() : []): VoiceInfo[] {
  const want = lang === 'te' ? /^te(-|_|$)/i : /^en(-|_|$)/i
  return all
    .filter((v) => want.test(v.lang))
    .map((v) => ({ name: v.name, lang: v.lang, local: v.localService }))
    .sort((a, b) => Number(b.local) - Number(a.local) || a.name.localeCompare(b.name))
}

/** voices load asynchronously in Chrome: resolves once they are known (or after 1.5 s) */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!synthSupported()) return Promise.resolve([])
  const now = speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

const MARKER = /\[\[(?:line|lines|part):[^\]]*\]\]/g
/** What is read aloud: no fenced code, no inline code, no Markdown symbols, no markers. */
export function speakable(text: string, lang: VoiceLang = 'en'): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, lang === 'te' ? ' (కోడ్ తెరపై ఉంది) ' : ' (code on screen) ')
    .replace(MARKER, (m) => {
      const [, kind, ref] = /\[\[(line|lines|part):([^\]]*)\]\]/.exec(m) ?? []
      if (kind === 'part') return (ref ?? '').replace(/[-_.:]+/g, ' ')
      return (lang === 'te' ? 'లైన్ ' : kind === 'lines' ? 'lines ' : 'line ') + (ref ?? '').replace('-', lang === 'te' ? ' నుండి ' : ' to ')
    })
    .replace(/`([^`]{1,40})`/g, '$1')
    .replace(/`[^`]*`/g, '')
    .replace(/[*_#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.:;!?।])/g, '$1')
    .trim()
}

/** Split off the complete sentences of a growing buffer; returns [sentences, rest]. */
export function takeSentences(buf: string): [string[], string] {
  // never split inside an open code fence
  const fences = (buf.match(/```/g) || []).length
  const safe = fences % 2 === 1 ? buf.slice(0, buf.lastIndexOf('```')) : buf
  const tail = buf.slice(safe.length)
  const out: string[] = []
  let last = 0
  const re = /([.!?।]+["')\]]?)(\s+)|(\n\s*\n)|(```\s*\n)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(safe))) {
    const end = m.index + m[0].length
    const s = safe.slice(last, end).trim()
    if (s) out.push(s)
    last = end
  }
  return [out, safe.slice(last) + tail]
}

export function createSpeaker() {
  const st = reactive({ speaking: false, error: '' })
  let buf = ''
  let pending = 0
  let lang: VoiceLang = 'en'
  let voice: SpeechSynthesisVoice | null = null
  let onIdle: (() => void) | null = null

  function say(text: string) {
    const t = speakable(text, lang)
    if (!t || !synthSupported()) return
    const u = new SpeechSynthesisUtterance(t)
    if (voice) u.voice = voice
    u.lang = voice?.lang || (lang === 'te' ? 'te-IN' : 'en-US')
    pending++
    st.speaking = true
    const end = () => {
      pending = Math.max(0, pending - 1)
      if (!pending) {
        st.speaking = false
        onIdle?.()
      }
    }
    u.onend = end
    u.onerror = (e) => {
      if ((e as SpeechSynthesisErrorEvent).error !== 'interrupted' && (e as SpeechSynthesisErrorEvent).error !== 'canceled') st.error = 'The device could not speak this answer.'
      end()
    }
    speechSynthesis.speak(u)
  }
  return {
    st,
    /** start a new answer with this language and voice (by name; null = the device default) */
    begin(l: VoiceLang, voiceName: string | null, idle?: () => void) {
      this.stop()
      lang = l
      st.error = ''
      onIdle = idle ?? null
      const all = synthSupported() ? speechSynthesis.getVoices() : []
      voice = all.find((v) => v.name === voiceName && voicesFor(l, [v]).length) ?? all.find((v) => voicesFor(l, [v]).length) ?? null
    },
    feed(delta: string) {
      buf += delta
      const [sentences, rest] = takeSentences(buf)
      buf = rest
      sentences.forEach(say)
    },
    flush() {
      if (buf.trim()) say(buf)
      buf = ''
      if (!pending) {
        st.speaking = false
        onIdle?.()
      }
    },
    /** interrupt: nothing more is said */
    stop() {
      buf = ''
      pending = 0
      onIdle = null
      if (synthSupported()) speechSynthesis.cancel()
      st.speaking = false
    },
  }
}
