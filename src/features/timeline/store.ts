import { defineStore } from 'pinia'
import { ref } from 'vue'

export type TimelineFilter = 'all' | 'projects' | 'tasks' | 'notes' | 'calendar' | 'reminders' | 'agents' | 'github' | 'ai' | 'keys' | 'places'
export type TimelineRange = 'all' | 'today' | '7' | '30'
export type TimelineMode = 'projects' | 'activity' | 'places'

/** Timeline view state: projects, the activity log or Places to Visit; category filter, tag filter and date range. */
export const useTimeline = defineStore('timeline', () => {
  const mode = ref<TimelineMode>('projects')
  /** Places is loaded the first time it is opened, then stays mounted (its state and scroll are kept) */
  const placesSeen = ref(false)
  const filter = ref<TimelineFilter>('all')
  const tag = ref<string | null>(null)
  const range = ref<TimelineRange>('all')
  return { mode, placesSeen, filter, tag, range }
})
