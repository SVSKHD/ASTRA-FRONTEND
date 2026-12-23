<script setup lang="ts">
/**
 * Plan: routines (your own, or the push/pull/legs and upper/lower starters), weekly programs, and
 * the schedule. Scheduled workouts also appear in Calendar (and, if you choose, as a to-do with a
 * reminder); removing one removes those too.
 */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { fmtDate, relDate } from '@/lib/date'
import { useFitness } from '../store'
import { addDaysIso, mondayOf } from '../engine'
import type { Routine, Scheduled } from '../types'

const ui = useUi()
const fit = useFitness()
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const upcoming = computed(() => {
  const t = fit.todayIso()
  const weeks = new Map<string, Scheduled[]>()
  for (const s of fit.schedule.filter((x) => x.scheduled_on >= t)) {
    const w = mondayOf(s.scheduled_on)
    weeks.set(w, [...(weeks.get(w) ?? []), s])
  }
  return [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0]))
})
const weekLabel = (mon: string) => {
  const t = mondayOf(fit.todayIso())
  return mon === t ? 'This week' : mon === addDaysIso(t, 7) ? 'Next week' : 'Week of ' + fmtDate(mon)
}
function routineMenu(e: MouseEvent, r: Routine) {
  ui.openMenu(e, [
    { icon: 'play_arrow', label: 'Start now', run: () => fit.startWorkout({ routineId: r.id }) },
    { icon: 'event', label: 'Schedule…', run: () => ui.open('fitSchedule', { routineId: r.id }) },
    { icon: 'edit', label: 'Edit', run: () => ui.open('fitRoutine', { id: r.id }) },
    { icon: 'content_copy', label: 'Duplicate', run: () => fit.saveRoutine({ name: r.name + ' (copy)', kind: r.kind, notes: r.notes, items: r.items }) },
    { sep: true },
    { icon: 'delete', label: 'Delete', danger: true, run: () => fit.deleteRoutine(r.id) },
  ])
}
function schedMenu(e: MouseEvent, s: Scheduled) {
  ui.openMenu(e, [
    ...(s.kind === 'workout' && s.status === 'planned' ? [{ icon: 'play_arrow', label: 'Start now', run: () => fit.startWorkout({ scheduled: s }) }, { icon: 'event_busy', label: 'Mark skipped', run: () => fit.setScheduledStatus(s, 'skipped') }] : []),
    ...(s.status === 'skipped' ? [{ icon: 'undo', label: 'Mark planned again', run: () => fit.setScheduledStatus(s, 'planned') }] : []),
    { sep: true },
    { icon: 'delete', label: 'Remove (also from Calendar and Todo)', danger: true, run: () => fit.removeScheduled(s) },
  ])
}
const programDays = (p: (typeof fit.programs)[number]) => DAYS.map((d, i) => ({ d, r: p.schedule.find((x) => x.weekday === i) }))
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-4 p-3 pb-10 md:p-4">
    <!-- routines -->
    <section class="flex flex-col gap-2" aria-label="Routines">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="h flex-1">Routines</h2>
        <button class="chip" @click="fit.addTemplate('ppl')"><span class="ms text-[15px]">add</span>Push · Pull · Legs</button>
        <button class="chip" @click="fit.addTemplate('upper_lower')"><span class="ms text-[15px]">add</span>Upper · Lower</button>
        <button class="btn btn-quiet" @click="ui.open('fitRoutine', {})"><span class="ms text-[18px]">add</span>New routine</button>
      </div>
      <p v-if="!fit.routines.length" class="empty">No routines yet. Build one, or add the push/pull/legs or upper/lower starters and change them as you like.</p>
      <div class="grid gap-2 md:grid-cols-2">
        <article v-for="r in fit.routines" :key="r.id" class="card">
          <div class="flex items-start gap-2">
            <button class="min-w-0 flex-1 border-0 bg-transparent p-0 text-left text-text" @click="ui.open('fitRoutine', { id: r.id })">
              <span class="block truncate font-[650]">{{ r.name }}</span>
              <span class="block text-[.78em] text-text2">{{ r.items.length }} exercises · {{ r.items.reduce((n, i) => n + i.sets, 0) }} sets{{ r.items.some((i) => i.group_key) ? ' · supersets' : '' }}{{ r.items.some((i) => i.drop_sets?.length) ? ' · drop sets' : '' }}</span>
            </button>
            <button class="icon-btn" :aria-label="`${r.name} options`" @click="routineMenu($event, r)"><span class="ms text-[20px]">more_horiz</span></button>
          </div>
          <p class="m-0 line-clamp-2 text-[.82em] text-text2">{{ r.items.map((i) => fit.nameOf(i.exercise_ref)).join(' · ') }}</p>
          <div class="flex gap-2">
            <button class="btn btn-primary" @click="fit.startWorkout({ routineId: r.id })"><span class="ms text-[18px]">play_arrow</span>Start</button>
            <button class="btn btn-quiet" @click="ui.open('fitSchedule', { routineId: r.id })"><span class="ms text-[18px]">event</span>Schedule</button>
          </div>
        </article>
      </div>
    </section>

    <!-- programs -->
    <section class="flex flex-col gap-2" aria-label="Programs">
      <div class="flex items-center gap-2">
        <h2 class="h flex-1">Weekly programs</h2>
        <button class="btn btn-quiet" :disabled="!fit.routines.length" @click="ui.open('fitProgram', {})"><span class="ms text-[18px]">add</span>New program</button>
      </div>
      <p v-if="!fit.programs.length" class="empty">A program repeats routines on set weekdays, with rest days between, and fills your calendar for the weeks you choose.</p>
      <article v-for="p in fit.programs" :key="p.id" class="card">
        <div class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate font-[650]">{{ p.name }}</span>
          <button class="btn btn-quiet" @click="ui.open('fitProgram', { id: p.id, scheduleNow: true })"><span class="ms text-[18px]">event_repeat</span>Schedule weeks</button>
          <button class="icon-btn" :aria-label="`Edit ${p.name}`" @click="ui.open('fitProgram', { id: p.id })"><span class="ms text-[20px]">edit</span></button>
        </div>
        <ol class="m-0 grid list-none grid-cols-7 gap-1 p-0">
          <li v-for="d in programDays(p)" :key="d.d" class="pd" :class="{ on: d.r?.routine_id }">
            <span class="text-[.7em] font-semibold text-text3">{{ d.d }}</span>
            <span class="truncate text-[.72em]">{{ d.r?.routine_id ? (fit.routine(d.r.routine_id)?.name ?? '—') : 'Rest' }}</span>
          </li>
        </ol>
      </article>
    </section>

    <!-- schedule -->
    <section class="flex flex-col gap-2" aria-label="Schedule">
      <div class="flex items-center gap-2">
        <h2 class="h flex-1">Schedule</h2>
        <button class="btn btn-quiet" @click="ui.open('fitSchedule', {})"><span class="ms text-[18px]">event</span>Schedule a workout</button>
      </div>
      <p v-if="!upcoming.length" class="empty">Nothing scheduled. Scheduled workouts show in Calendar too.</p>
      <div v-for="[mon, items] in upcoming" :key="mon" class="flex flex-col gap-1">
        <span class="label">{{ weekLabel(mon) }}</span>
        <div v-for="x in items" :key="x.id" class="srow">
          <span class="ms text-[19px]" :class="x.kind === 'rest' ? 'text-text3' : x.status === 'done' ? 'text-ok' : x.status === 'skipped' ? 'text-text3' : 'text-accent'">{{ x.kind === 'rest' ? 'bedtime' : x.status === 'done' ? 'check_circle' : x.status === 'skipped' ? 'event_busy' : 'fitness_center' }}</span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate" :class="{ 'line-through text-text3': x.status === 'skipped' }">{{ x.kind === 'rest' ? 'Rest day' : (fit.routine(x.routine_id)?.name ?? 'Workout') }}</span>
            <span class="text-[.76em] text-text2">{{ relDate(x.scheduled_on) }}{{ x.start_time ? ' · ' + x.start_time : '' }}{{ x.calendar_doc_id ? ' · in Calendar' : '' }}{{ x.todo_doc_id ? ' · to-do' : '' }}{{ x.reminder_doc_id ? ' · reminder' : '' }}</span>
          </span>
          <button class="icon-btn" :aria-label="`Options for ${relDate(x.scheduled_on)}`" @click="schedMenu($event, x)"><span class="ms text-[20px]">more_horiz</span></button>
        </div>
      </div>
    </section>
  </ScrollArea>
</template>

<style scoped>
.h {
  margin: 0;
  font-size: 0.98em;
  font-weight: 650;
}
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.pd {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 2px;
  border-radius: 10px;
  background: var(--fill);
}
.pd.on {
  background: var(--accent-soft);
  color: var(--accent);
}
.srow {
  display: flex;
  min-height: 52px;
  align-items: center;
  gap: 10px;
  padding: 4px 4px 4px 8px;
  border-bottom: 1px solid var(--sep);
}
.empty {
  margin: 0;
  padding: 14px;
  border: 1px dashed var(--sep);
  border-radius: var(--r2);
  font-size: 0.86em;
  color: var(--text2);
}
</style>
