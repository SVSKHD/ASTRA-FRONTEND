import type { BubbleState } from './types'

/**
 * Bridge for a real voice backend (WebSocket/WebRTC). While nothing calls the
 * setters, the stage simulates amplitude. Exposed as `window.BubblesVoice`, as in
 * the prototype, so an audio pipeline can drive Bubbles' mouth and mood.
 */
export interface VoiceBusApi {
  /** true once a real pipeline has reported amplitude */
  real: boolean
  mic: number
  out: number
  /** mouth openness 0..1 from visemes, or null to follow amplitude */
  vis: number | null
  playing: boolean
  setMicAmplitude(v: number): void
  setAssistantAmplitude(v: number): void
  setViseme(v: number | null): void
  setPlayback(on: boolean): void
  setState(s: BubbleState): void
  interrupt(): void
  setConnection(c: string): void
  onState?: (s: BubbleState) => void
  onInterrupt?: () => void
  onConn?: (c: string) => void
}

export const VoiceBus: VoiceBusApi = {
  real: false,
  mic: 0,
  out: 0,
  vis: null,
  playing: false,
  setMicAmplitude(v) {
    this.real = true
    this.mic = +v || 0
  },
  setAssistantAmplitude(v) {
    this.real = true
    this.out = +v || 0
  },
  setViseme(v) {
    this.vis = v == null ? null : +v
  },
  setPlayback(on) {
    this.playing = !!on
  },
  setState(s) {
    this.onState?.(s)
  },
  interrupt() {
    this.onInterrupt?.()
  },
  setConnection(c) {
    this.onConn?.(c)
  },
}

try {
  ;(window as unknown as { BubblesVoice: VoiceBusApi }).BubblesVoice = VoiceBus
} catch {
  /* no window */
}
