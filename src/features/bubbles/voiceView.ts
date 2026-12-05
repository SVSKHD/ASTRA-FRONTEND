import { computed } from 'vue'
import { useSettings } from '@/stores/settings'
import { useMockAdapters } from '@/api/client'
import { speechSupported } from './speech'
import { useBubbles, STATE_LABEL } from './store'
import type { BubbleState } from './types'

const CONN: Record<string, [string, string]> = {
  simulated: ['Simulated · voice backend not connected', 'var(--warn)'],
  connecting: ['Connecting to the voice backend…', 'var(--accent)'],
  connected: ['Connected · Aureon voice gateway', 'var(--ok)'],
  live: ['Browser speech · answers from Claude via Aureon', 'var(--ok)'],
  typing: ['Typing only · this browser has no speech recognition', 'var(--warn)'],
  disconnected: ['Voice backend disconnected', 'var(--bad)'],
}

/** Shared bits of the expanded voice dialog and the minimised bar. */
export function useVoiceView() {
  const b = useBubbles()
  const settings = useSettings()
  const cs = computed(() => settings.s.voiceConn)
  const eff = computed<BubbleState>(() => (cs.value === 'disconnected' ? 'disconnected' : b.voice?.st || 'idle'))
  const conn = computed(() => (!useMockAdapters() ? CONN[speechSupported() ? 'live' : 'typing'] : CONN[cs.value] || CONN.simulated))
  const st = computed(() => b.voice?.st || 'idle')
  return {
    eff,
    stL: computed(() => STATE_LABEL[eff.value]),
    connL: computed(() => conn.value[0]),
    connC: computed(() => conn.value[1]),
    micI: computed(() => (st.value === 'listening' ? 'stop' : st.value === 'speaking' ? 'front_hand' : 'mic')),
    micL: computed(() => (st.value === 'listening' ? 'Stop listening' : st.value === 'speaking' ? 'Interrupt Bubbles' : 'Talk to Bubbles')),
    micBg: computed(() => (cs.value === 'disconnected' ? 'var(--fill)' : st.value === 'listening' ? 'var(--ok)' : 'var(--accent)')),
  }
}
