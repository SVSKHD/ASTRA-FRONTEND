/**
 * Learning Studio state. Progress and preferences come from Aureon (docs/learning-api.md); the
 * scores are computed there from evidence, never here. Sections list only what is built: a
 * section appears once it works end to end (docs/learning/TRACKING.md has the plan).
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { learningApi, learningAvailable, learningServer } from './api'
import type { Evidence, Indicator, IndicatorKey, Preferences, Progress } from './types'

export type LearningSection = 'dashboard' | 'courses' | 'playground' | 'mentor' | 'history'
export const SECTIONS: { k: LearningSection; l: string; i: string }[] = [
  { k: 'dashboard', l: 'Dashboard', i: 'space_dashboard' },
  { k: 'courses', l: 'Courses', i: 'auto_stories' },
  { k: 'playground', l: 'Playground', i: 'science' },
  { k: 'mentor', l: 'Mentor', i: 'record_voice_over' },
  { k: 'history', l: 'History', i: 'history' },
]

const todayIso = () => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export const useLearning = defineStore('learning', () => {
  const ui = useUi()
  const available = learningAvailable()
  const section = ref<LearningSection>('dashboard')
  const ready = ref(false)
  const loading = ref(false)
  const error = ref('')
  const progress = ref<Progress | null>(null)
  const prefs = ref<Preferences | null>(null)
  const history = ref<Evidence[]>([])
  const historyTotal = ref(0)

  const indicator = (k: IndicatorKey): Indicator | null => progress.value?.indicators.find((i) => i.key === k) ?? null
  const hasEvidence = computed(() => !!progress.value?.indicators.some((i) => i.n > 0))

  async function init(force = false) {
    if (!available || loading.value || (ready.value && !force)) return
    loading.value = true
    error.value = ''
    learningServer.missing = false
    try {
      const [p, pr] = await Promise.all([learningApi.progress(), learningApi.preferences()])
      progress.value = p
      prefs.value = pr
      ready.value = true
    } catch (e) {
      error.value = (e as Error).message
    } finally {
      loading.value = false
    }
  }
  async function refresh() {
    try {
      progress.value = await learningApi.progress()
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function loadHistory(more = false) {
    try {
      const page = await learningApi.evidence({ offset: more ? history.value.length : 0, limit: 50 })
      history.value = more ? [...history.value, ...page.items] : page.items
      historyTotal.value = page.total
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function savePrefs(patch: Parameters<typeof learningApi.setPreferences>[0]) {
    try {
      prefs.value = await learningApi.setPreferences(patch)
      return true
    } catch (e) {
      ui.toast((e as Error).message, 'error')
      return false
    }
  }
  async function exportAll() {
    try {
      const data = await learningApi.exportAll()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `astra-learning-${todayIso()}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      ui.toast('Your learning data was downloaded', 'download')
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function deleteAll() {
    try {
      await learningApi.deleteAll()
      progress.value = null
      history.value = []
      historyTotal.value = 0
      ready.value = false
      await init(true)
      ui.toast('Your learning data was deleted', 'delete')
      return true
    } catch (e) {
      ui.toast((e as Error).message, 'error')
      return false
    }
  }

  return { available, section, ready, loading, error, server: learningServer, progress, prefs, history, historyTotal, indicator, hasEvidence, init, refresh, loadHistory, savePrefs, exportAll, deleteAll, todayIso }
})
