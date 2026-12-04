import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { BubbleState } from './types'

/** Voice conversation with Bubbles. Extended by the Bubbles feature. */
export interface VoiceSession {
  st: BubbleState
  mode: 'expanded' | 'mini'
  [k: string]: unknown
}

export const useBubbles = defineStore('bubbles', () => {
  const voice = ref<VoiceSession | null>(null)
  return { voice }
})
