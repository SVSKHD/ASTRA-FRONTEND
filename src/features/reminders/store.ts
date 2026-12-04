import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useWorkspace } from '@/stores/workspace'
import { useUi } from '@/stores/ui'
import { TODAY, addDays, hm } from '@/lib/date'
import { nextOccurrence, occurrenceDone, occurrenceTime, occursOn } from './recurrence'
import type { ISODate, Reminder } from '@/types'

export type RemFilter = 'today' | 'upcoming' | 'recurring' | 'overdue' | 'completed' | 'paused'
export type RemMode = 'today' | 'overdue' | 'up' | 'series' | 'done'
export interface RemEntry {
  r: Reminder
  ds: ISODate | null
  mode: RemMode
  at?: string
}

/** Reminders dialog view state and the grouped lists it shows. */
export const useReminders = defineStore('reminders', () => {
  const ws = useWorkspace()
  const ui = useUi()
  const filter = ref<RemFilter>('today')

  const lists = computed(() => {
    const now = hm(new Date(ui.now))
    const L: Record<RemFilter, RemEntry[]> = { today: [], overdue: [], upcoming: [], recurring: [], completed: [], paused: [] }
    ws.reminders.forEach((r) => {
      const rec = r.rec.freq !== 'none'
      if (rec) L.recurring.push({ r, ds: null, mode: 'series' })
      if (r.paused) L.paused.push({ r, ds: null, mode: 'series' })
      if (!r.paused && occursOn(r, TODAY)) {
        L.today.push({ r, ds: TODAY, mode: 'today' })
        if (!occurrenceDone(r, TODAY) && r.rec.freq !== 'hourly' && occurrenceTime(r, TODAY) < now) L.overdue.push({ r, ds: TODAY, mode: 'overdue' })
      }
      if (!rec && !r.done && r.date < TODAY && !r.paused) L.overdue.push({ r, ds: r.date, mode: 'overdue' })
      if (!r.paused) {
        const n = rec ? nextOccurrence(r, TODAY, false) : !r.done && r.date > TODAY ? r.date : null
        if (n && n <= addDays(TODAY, 45)) L.upcoming.push({ r, ds: n, mode: 'up' })
      }
      if (!rec && r.done) L.completed.push({ r, ds: r.date, mode: 'done', at: r.doneAt || r.date })
      if (rec) r.doneOcc.forEach((x) => L.completed.push({ r, ds: x, mode: 'done', at: x + 'T' + r.time }))
    })
    const tk = (x: RemEntry) => (x.ds || '') + occurrenceTime(x.r, x.ds || TODAY)
    L.today.sort((a, b) => occurrenceTime(a.r, TODAY).localeCompare(occurrenceTime(b.r, TODAY)))
    L.overdue.sort((a, b) => tk(a).localeCompare(tk(b)))
    L.upcoming.sort((a, b) => tk(a).localeCompare(tk(b)))
    L.completed.sort((a, b) => String(b.at).localeCompare(String(a.at)))
    L.recurring.sort((a, b) => a.r.time.localeCompare(b.r.time))
    return L
  })

  return { filter, lists }
})
