import { defineStore } from 'pinia'
import { ref } from 'vue'

export type FitnessView = 'library' | 'workout' | 'history'

export const useFitnessUi = defineStore('fitnessUi', () => {
  const view = ref<FitnessView>('library')
  return { view }
})
