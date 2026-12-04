import { aureon, must, useMockAdapters, type Schemas } from '@/api/client'

/** Aureon voice intent: transcript → navigation intent. It never performs actions itself. */
export type VoiceIntent = Schemas['VoiceOut']
export interface VoiceService {
  /** null in mock mode (Bubbles keeps its simulated replies) */
  intent(transcript: string): Promise<VoiceIntent | null>
}
const live: VoiceService = {
  intent: async (transcript) => must(await aureon.POST('/api/v1/voice/intent', { body: { transcript } })),
}
const mock: VoiceService = { intent: async () => null }
export const voiceService: VoiceService = useMockAdapters() ? mock : live
