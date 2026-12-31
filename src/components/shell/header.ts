import { reactive } from 'vue'
import type { TabId } from '@/stores/ui'

/**
 * Header text per tab. Calendar and Notes update theirs from their own view state;
 * Todo's is derived from the selected date in AppHeader.
 */
export const tabHeader = reactive<Record<Exclude<TabId, 'todo'>, { sub: string; title: string }>>({
  calendar: { sub: 'Calendar', title: '' },
  notes: { sub: 'Notes', title: 'All notes' },
  timeline: { sub: 'Timeline', title: 'Activity' },
  chat: { sub: 'Chat', title: 'Chat' },
  fitness: { sub: 'Fitness', title: 'Today' },
  learning: { sub: 'Learning', title: 'Dashboard' },
  journal: { sub: 'Trade journal', title: 'This month' },
})
