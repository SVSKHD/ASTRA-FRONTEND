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
  /**
   * Writing assistant (Aureon's writing endpoint, Claude through the gateway). Off until the
   * person turns it on; automatic checks (text sent after a typing pause) are a separate opt-in.
   */
  writingOn: boolean
  writingMode: 'manual' | 'auto' | string
  writingSpell: boolean
  writingGrammar: boolean
  /** clearer sentences (clarity suggestions) */
  writingSentences: boolean
  writingStyle: 'neutral' | 'professional' | 'friendly' | 'concise' | string
  /** typing pause before an automatic check, ms */
  writingDelay: number
  /**
   * GitHub branches archived in this app (hidden from the Branches pane; still on GitHub):
   * repo id → branch names. Synced with the other settings, so every device agrees.
   */
  ghArchived: Record<string, string[]>
  /**
   * Project vocabulary: names and technical terms speech correction and extraction must keep
   * exactly (synced, so every device uses the same list).
   */
  aiVocabulary: string[]
  /** Fitness: weight and length units for display (stored in kg / cm), default rest, auto-start rest after a set */
  fitnessUnit: 'kg' | 'lb'
  fitnessLength: 'cm' | 'in'
  fitnessRest: number
  fitnessAutoRest: boolean
  fitnessAwake: boolean
  /** Fitness 3D: show reviewed 3D movements, turn the camera slowly by itself */
  fitness3d: boolean
  fitness3dAutoRotate: boolean
  /**
   * Reviews of the 3D movement drafts, per clip: the clip's content hash, when, approved or not
   * (with what needs changing). Only approved clips with a matching hash are shown.
   */
  fitness3dReview: Record<string, { hash: string; at: string; ok: boolean; note?: string }>
  /** trading */
  tradeUrl: string
  tradeSame: boolean
  voiceConn: 'simulated' | 'connected' | 'disconnected' | string
}

export const useSettings = defineStore('settings', () => {
  const s = reactive<WorkspaceSettings>({
    weekStart: 1, google: true, gov: true, hindu: true, pournami: true, sankata: true, banners: true, sound: false, badge: true, haptics: true,
    snooze: '10m', ai: 'http://ai.local:8700', aiOn: true, provider: 'aureon', mSpell: 'aureon-lite', mGrammar: 'aureon-lite',
    mMerge: 'claude-sonnet', mVoice: 'aureon-voice', mTask: 'llama3.1-8b',
    writingOn: false, writingMode: 'manual', writingSpell: true, writingGrammar: true, writingSentences: false, writingStyle: 'neutral', writingDelay: 1500,
    ghArchived: {},
    aiVocabulary: ['Astra', 'Aureon', 'Aquakart', 'Spasta', 'Kratos', 'Jenkins', 'GitHub', 'cTrader', 'MT5', 'XAUUSD'],
    fitnessUnit: 'kg', fitnessLength: 'cm', fitnessRest: 90, fitnessAutoRest: true, fitnessAwake: true,
    fitness3d: true, fitness3dAutoRotate: false, fitness3dReview: {},
    tradeUrl: '/trading', tradeSame: true, voiceConn: 'simulated',
  })
  function set<K extends keyof WorkspaceSettings>(k: K, v: WorkspaceSettings[K]) {
    s[k] = v
  }
  return { s, set }
})
