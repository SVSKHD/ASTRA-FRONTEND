import { defineStore } from 'pinia'
import { ref } from 'vue'

export type TimelineFilter = 'all' | 'tasks' | 'notes' | 'calendar' | 'reminders' | 'agents' | 'github' | 'ai' | 'keys'
export type TimelineRange = 'all' | 'today' | '7' | '30'

/** Timeline view state: category filter, tag filter and date range. */
export const useTimeline = defineStore('timeline', () => {
  const filter = ref<TimelineFilter>('all')
  const tag = ref<string | null>(null)
  const range = ref<TimelineRange>('all')
  return { filter, tag, range }
})
