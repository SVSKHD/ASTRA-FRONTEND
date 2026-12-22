/**
 * Shared audio capture for Astra (chat dictation, recordings, Bubbles can use it too):
 * a MediaRecorder for the audio itself (playback, upload for server transcription) and the
 * browser's speech recognition for live text, both from one microphone permission.
 * pause / resume / stop / cancel; a level meter for the UI. Audio stays in the browser unless
 * the person uploads it for transcription.
 */
import { reactive } from 'vue'
import { speechSupported, startRecognition, type Recognizer } from '@/features/bubbles/speech'

export type SpeechLang = 'en' | 'te' | 'hi' | 'mx'
export interface Recording {
  status: 'idle' | 'starting' | 'recording' | 'paused' | 'stopped' | 'error'
  /** finished text from live recognition */
  text: string
  /** words still being recognised */
  interim: string
  elapsed: number
  level: number
  blob: Blob | null
  url: string | null
  error: string
  live: boolean
}

const pickType = () => {
  const M = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder
  if (!M) return ''
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => M.isTypeSupported?.(t)) ?? ''
}
export const recordingSupported = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export function createRecorder(lang: () => SpeechLang) {
  const r = reactive<Recording>({ status: 'idle', text: '', interim: '', elapsed: 0, level: 0, blob: null, url: null, error: '', live: speechSupported() })
  let stream: MediaStream | null = null
  let rec: MediaRecorder | null = null
  let chunks: Blob[] = []
  let recog: Recognizer | null = null
  let ctx: AudioContext | null = null
  let raf = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let t0 = 0
  let acc = 0
  let cancelled = false

  function listen() {
    if (!r.live) return
    const base = r.text
    recog = startRecognition(
      lang(),
      {
        partial: (t) => (r.interim = t),
        final: (t) => {
          r.text = (base + (base && t ? ' ' : '') + t).trim()
          r.interim = ''
        },
        error: (m) => {
          // live text failed; the recording itself carries on
          r.error = m
        },
      },
      { continuous: true },
    )
  }
  function meter() {
    if (!stream || typeof AudioContext === 'undefined') return
    ctx = new AudioContext()
    const an = ctx.createAnalyser()
    an.fftSize = 256
    ctx.createMediaStreamSource(stream).connect(an)
    const buf = new Uint8Array(an.frequencyBinCount)
    const loop = () => {
      an.getByteTimeDomainData(buf)
      let peak = 0
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
      r.level = r.status === 'recording' ? Math.min(1, peak / 64) : 0
      raf = requestAnimationFrame(loop)
    }
    loop()
  }
  async function start() {
    if (r.status === 'recording' || r.status === 'starting') return
    cancelled = false
    reset()
    r.status = 'starting'
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      r.status = 'error'
      r.error = (e as Error).name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser to record.' : 'No microphone is available.'
      return
    }
    const type = pickType()
    rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    chunks = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    rec.onstop = () => {
      if (cancelled) return
      r.blob = new Blob(chunks, { type: rec?.mimeType || type || 'audio/webm' })
      r.url = URL.createObjectURL(r.blob)
    }
    rec.start(1000)
    r.status = 'recording'
    t0 = Date.now()
    acc = 0
    timer = setInterval(() => (r.elapsed = acc + (r.status === 'recording' ? Date.now() - t0 : 0)), 200)
    meter()
    listen()
  }
  function pause() {
    if (r.status !== 'recording') return
    rec?.pause()
    recog?.stop()
    recog = null
    acc += Date.now() - t0
    r.status = 'paused'
  }
  function resume() {
    if (r.status !== 'paused') return
    rec?.resume()
    t0 = Date.now()
    r.status = 'recording'
    listen()
  }
  function release() {
    clearInterval(timer)
    cancelAnimationFrame(raf)
    void ctx?.close().catch(() => {})
    ctx = null
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    r.level = 0
  }
  function stop() {
    if (r.status !== 'recording' && r.status !== 'paused') return
    if (r.status === 'recording') acc += Date.now() - t0
    r.elapsed = acc
    recog?.stop()
    recog = null
    if (rec && rec.state !== 'inactive') rec.stop()
    r.status = 'stopped'
    release()
  }
  function cancel() {
    cancelled = true
    recog?.abort()
    recog = null
    if (rec && rec.state !== 'inactive') rec.stop()
    release()
    reset()
  }
  function reset() {
    if (r.url) URL.revokeObjectURL(r.url)
    Object.assign(r, { status: 'idle', text: '', interim: '', elapsed: 0, level: 0, blob: null, url: null, error: '' })
  }
  /** an uploaded file takes the recording's place (for playback and transcription) */
  function useFile(f: File) {
    cancel()
    cancelled = false
    r.blob = f
    r.url = URL.createObjectURL(f)
    r.status = 'stopped'
  }
  return { r, start, pause, resume, stop, cancel, reset, useFile }
}

export const fmtElapsed = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
