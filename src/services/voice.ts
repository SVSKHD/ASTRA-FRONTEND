import { api, useMockAdapters } from '@/api/client'

/** Aureon voice intent: transcript → navigation intent. Never performs actions itself. */
export interface VoiceIntent {
  intent: string
  route: string | null
  params: Record<string, string>
  source: 'rules' | 'model'
}
export interface VoiceService {
  intent(transcript: string): Promise<VoiceIntent>
}
const aureon: VoiceService = { intent: (transcript) => api.post('/v1/voice/intent', { transcript }) }
const mock: VoiceService = {
  intent: async (t) => ({ intent: /task/i.test(t) ? 'open_todo' : 'unknown', route: /task/i.test(t) ? '/todo' : null, params: {}, source: 'rules' }),
}
export const voiceService: VoiceService = useMockAdapters() ? mock : aureon
