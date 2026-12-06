import { defineStore } from 'pinia'
import { reactive } from 'vue'

export interface WorkspaceSettings {
  /** 0 = Sunday, 1 = Monday */
  weekStart: 0 | 1
  /** calendar overlays */
  google: boolean
  gov: boolean
  hindu: boolean
  pournami: boolean
  sankata: boolean
  /** notifications */
  banners: boolean
  sound: boolean
  badge: boolean
  snooze: string
  /** touch: a light tap when controls are pressed (phones and tablets) */
  haptics: boolean
  /** Bubbles / AI */
  ai: string
  aiOn: boolean
  provider: string
  mSpell: string
  mGrammar: string
  mMerge: string
  mVoice: string
  mTask: string
  /** trading */
  tradeUrl: string
  tradeSame: boolean
  voiceConn: 'simulated' | 'connected' | 'disconnected' | string
}

export const useSettings = defineStore('settings', () => {
  const s = reactive<WorkspaceSettings>({
    weekStart: 1, google: true, gov: true, hindu: true, pournami: true, sankata: true, banners: true, sound: false, badge: true, haptics: true,
    snooze: '10m', ai: 'http://ai.local:8700', aiOn: true, provider: 'aureon', mSpell: 'aureon-lite', mGrammar: 'aureon-lite',
    mMerge: 'claude-sonnet', mVoice: 'aureon-voice', mTask: 'llama3.1-8b', tradeUrl: '/trading', tradeSame: true, voiceConn: 'simulated',
  })
  function set<K extends keyof WorkspaceSettings>(k: K, v: WorkspaceSettings[K]) {
    s[k] = v
  }
  return { s, set }
})
