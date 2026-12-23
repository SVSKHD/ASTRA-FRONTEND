<script setup lang="ts">
/**
 * Today: the fitness dashboard. Every number comes from Aureon's rows (stats, records, schedule,
 * body metrics). With nothing recorded, tiles say so; nothing is estimated or invented.
 */
import { computed, onMounted, ref } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { fmtDate, relDate } from '@/lib/date'
import { useFitness } from '../store'
import { fitnessApi } from '../api'
import { MUSCLE_LABEL } from '../catalogue'
import { addDaysIso, elapsedSeconds, fmtDuration, fmtWeight, fromKg, mondayOf, RECORD_LABEL } from '../engine'
import MuscleMap from '../MuscleMap.vue'
import FitChart from '../FitChart.vue'
import type { Muscle, Stats } from '../types'

const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const today = fit.todayIso()

/* this week, Monday first */
const week = computed(() => {
  const mon = mondayOf(today)
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDaysIso(mon, i)
    const sched = fit.scheduleFor(day)
    const done = fit.history.filter((h) => h.status === 'completed' && h.started_at.slice(0, 10) === day).length
    return { day, dow: new Date(day + 'T12:00').toLocaleDateString(undefined, { weekday: 'narrow' }), num: Number(day.slice(8)), sched, done, isToday: day === today }
  })
})
const todays = computed(() => fit.today.filter((x) => x.kind === 'workout'))
const restToday = computed(() => fit.today.some((x) => x.kind === 'rest'))
const nextPlanned = computed(() => fit.schedule.find((x) => x.scheduled_on > today && x.kind === 'workout' && x.status === 'planned') ?? null)

const st = computed(() => fit.stats)
const thisWeek = computed(() => st.value?.weeks.find((w) => w.week_start === mondayOf(today)) ?? null)
const completion = computed(() => (st.value && st.value.scheduled ? Math.round((st.value.completed_scheduled / st.value.scheduled) * 100) : null))
const weekBars = computed(() =>
  (st.value?.weeks ?? []).map((w) => ({
    label: new Date(w.week_start + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    value: w.sessions,
    tip: `Week of ${fmtDate(w.week_start)}: ${w.sessions} workout${w.sessions === 1 ? '' : 's'}, ${w.sets} sets, ${fmtWeight(w.volume_kg, unit.value)} volume, ${w.minutes} min`,
  })),
)
const muscleCounts = computed(() => Object.fromEntries((st.value?.muscles ?? []).map((m) => [m.muscle, m.sets])))
const topMuscles = computed(() => [...(st.value?.muscles ?? [])].sort((a, b) => b.sets - a.sets).slice(0, 8))
const maxSets = computed(() => Math.max(1, ...topMuscles.value.map((m) => m.sets)))
const recent = computed(() => [...fit.records].sort((a, b) => b.achieved_at.localeCompare(a.achieved_at)).slice(0, 5))
const bw = computed(() => fit.body.filter((b) => b.kind === 'bodyweight').sort((a, b) => b.measured_at.localeCompare(a.measured_at)))
const bwDelta = computed(() => (bw.value.length > 1 ? bw.value[0].value - bw.value[1].value : null))

/* recovery: muscles worked in the last 48 hours (from real sets) */
const recovering = ref<Stats['muscles']>([])
onMounted(async () => {
  try {
    recovering.value = (await fitnessApi.stats(addDaysIso(today, -1), today)).muscles.filter((m) => m.sets > 0)
  } catch {
    recovering.value = []
  }
})
const elapsed = computed(() => (fit.active ? fmtDuration(elapsedSeconds(fit.active.session, Date.now())) : ''))
const recLabel = (k: keyof typeof RECORD_LABEL) => RECORD_LABEL[k]
const recValue = (r: (typeof fit.records)[number]) =>
  r.kind === 'max_weight' ? fmtWeight(r.value, unit.value) + (r.reps ? ` × ${r.reps}` : '') : r.kind === 'max_volume' ? fmtWeight(r.value, unit.value) : r.kind === 'max_duration' ? fmtDuration(r.value) : `${r.value} reps`
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-3.5 p-3 pb-10 md:p-4">
    <!-- today -->
    <section class="card hero" aria-label="Today">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="label">{{ fmtDate(today) }}</span>
        <template v-if="fit.active">
          <span class="text-[1.25em] font-[680]">{{ fit.active.session.name }} in progress</span>
          <span class="text-[.86em] text-text2">{{ fit.active.session.status === 'paused' ? 'Paused' : 'Running' }} · {{ elapsed }} · {{ fit.active.sets.filter((x) => x.completed).length }} sets logged</span>
        </template>
        <template v-else-if="todays.length">
          <span class="text-[1.25em] font-[680]">{{ fit.routine(todays[0].routine_id)?.name ?? 'Workout' }}</span>
          <span class="text-[.86em] text-text2">
            {{ todays[0].start_time ? 'Planned at ' + todays[0].start_time : 'Planned for today' }} ·
            {{ fit.routine(todays[0].routine_id)?.items.length ?? 0 }} exercises{{ todays[0].status === 'done' ? ' · done' : '' }}
          </span>
        </template>
        <template v-else-if="restToday">
          <span class="text-[1.25em] font-[680]">Rest day</span>
          <span class="text-[.86em] text-text2">Recovery is planned for today{{ nextPlanned ? ` · next: ${fit.routine(nextPlanned.routine_id)?.name ?? 'workout'} ${relDate(nextPlanned.scheduled_on)}` : '' }}</span>
        </template>
        <template v-else>
          <span class="text-[1.25em] font-[680]">Nothing scheduled today</span>
          <span class="text-[.86em] text-text2">{{ nextPlanned ? `Next: ${fit.routine(nextPlanned.routine_id)?.name ?? 'workout'} ${relDate(nextPlanned.scheduled_on)}` : 'Plan a week in Plan, or start an empty workout.' }}</span>
        </template>
      </div>
      <div class="flex flex-none flex-wrap gap-2">
        <button v-if="fit.active" class="btn btn-primary" @click="fit.section = 'workout'"><span class="ms text-[18px]">play_arrow</span>Resume</button>
        <button v-else-if="todays.length && todays[0].status !== 'done'" class="btn btn-primary" @click="fit.startWorkout({ scheduled: todays[0] })"><span class="ms text-[18px]">play_arrow</span>Start</button>
        <button v-else class="btn btn-quiet" @click="fit.startWorkout({ name: 'Workout' })"><span class="ms text-[18px]">add</span>Empty workout</button>
      </div>
    </section>

    <!-- this week -->
    <section class="card" aria-label="This week">
      <div class="flex items-center justify-between">
        <h2 class="h">This week</h2>
        <button class="chip" @click="ui.open('fitSchedule', { day: today })"><span class="ms text-[15px]">add</span>Schedule</button>
      </div>
      <ol class="m-0 grid list-none grid-cols-7 gap-1 p-0">
        <li v-for="d in week" :key="d.day" class="day" :class="{ now: d.isToday }" :aria-label="`${fmtDate(d.day)}: ${d.done ? d.done + ' workout done' : d.sched.length ? d.sched.map((x) => (x.kind === 'rest' ? 'rest day' : (fit.routine(x.routine_id)?.name ?? 'workout') + ' ' + x.status)).join(', ') : 'nothing planned'}`">
          <span class="text-[.7em] font-semibold text-text3">{{ d.dow }}</span>
          <span class="text-[.95em] font-[650] tabular-nums">{{ d.num }}</span>
          <span class="ms text-[17px]" :class="d.done ? 'text-ok' : d.sched.some((x) => x.kind === 'workout') ? 'text-accent' : 'text-text3'">
            {{ d.done ? 'check_circle' : d.sched.some((x) => x.kind === 'workout') ? 'fitness_center' : d.sched.some((x) => x.kind === 'rest') ? 'bedtime' : 'remove' }}
          </span>
        </li>
      </ol>
    </section>

    <!-- numbers -->
    <section class="grid grid-cols-2 gap-2.5 md:grid-cols-4" aria-label="This week in numbers">
      <div class="card tile"><span class="label">Workouts this week</span><b>{{ thisWeek?.sessions ?? 0 }}</b><span class="sub">{{ thisWeek ? thisWeek.minutes + ' min' : 'none yet' }}</span></div>
      <div class="card tile"><span class="label">Volume this week</span><b>{{ thisWeek ? fmtWeight(thisWeek.volume_kg, unit) : '—' }}</b><span class="sub">{{ thisWeek?.sets ?? 0 }} working sets</span></div>
      <div class="card tile"><span class="label">Streak</span><b>{{ st?.streak_days ?? 0 }} {{ (st?.streak_days ?? 0) === 1 ? 'day' : 'days' }}</b><span class="sub">{{ st?.last_workout_at ? 'last ' + relDate(st.last_workout_at.slice(0, 10)) : 'no workouts yet' }}</span></div>
      <div class="card tile"><span class="label">Plan completed</span><b>{{ completion == null ? '—' : completion + '%' }}</b><span class="sub">{{ st ? `${st.completed_scheduled} of ${st.scheduled} planned · ${st.rest_days} rest days` : 'nothing planned' }}</span></div>
    </section>

    <div class="grid gap-3.5 lg:grid-cols-2">
      <section class="card" aria-label="Training activity">
        <h2 class="h">Workouts per week</h2>
        <FitChart :points="weekBars" title="Workouts per week, last 12 weeks" empty="No workouts in the last 12 weeks" />
      </section>
      <section class="card" aria-label="Muscles trained">
        <h2 class="h">Muscles trained · 12 weeks</h2>
        <div v-if="topMuscles.length" class="flex flex-wrap items-center gap-4">
          <MuscleMap :counts="muscleCounts" :size="150" :labels="false" interactive @pick="fit.browseMuscle" />
          <ul class="m-0 flex min-w-[160px] flex-1 list-none flex-col gap-1.5 p-0">
            <li v-for="m in topMuscles" :key="m.muscle" class="grid grid-cols-[minmax(0,6.5em)_minmax(0,1fr)_auto] items-center gap-2 text-[.82em]">
              <span class="truncate">{{ MUSCLE_LABEL[m.muscle as Muscle] ?? m.muscle }}</span>
              <i class="mbar" :style="{ width: Math.max(4, (m.sets / maxSets) * 100) + '%' }" />
              <span class="tabular-nums text-text2">{{ m.sets }}</span>
            </li>
          </ul>
        </div>
        <p v-else class="empty">Muscles fill in as you log sets.</p>
      </section>
    </div>

    <div class="grid gap-3.5 lg:grid-cols-3">
      <section class="card" aria-label="Recovery">
        <h2 class="h">Recovery</h2>
        <p v-if="recovering.length" class="m-0 text-[.88em] leading-relaxed text-text2">
          Worked in the last 48 hours: <b class="text-text">{{ recovering.map((m) => MUSCLE_LABEL[m.muscle as Muscle] ?? m.muscle).join(', ') }}</b>. Give them a rest day or train other muscles today.
        </p>
        <p v-else class="m-0 text-[.88em] text-text2">No sets in the last 48 hours.</p>
        <p class="m-0 mt-2 text-[.78em] text-text3">This is a reminder of what you trained, not medical advice.</p>
      </section>
      <section class="card" aria-label="Personal records">
        <h2 class="h">Recent personal records</h2>
        <ul v-if="recent.length" class="m-0 flex list-none flex-col gap-1.5 p-0">
          <li v-for="r in recent" :key="r.exercise_ref + r.kind" class="flex items-center gap-2 text-[.86em]">
            <span class="ms text-[17px] text-accent">trophy</span>
            <button class="min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-text" @click="ui.open('fitExercise', { exRef: r.exercise_ref })">{{ r.exercise_name }}</button>
            <span class="whitespace-nowrap text-text2">{{ recLabel(r.kind) }} {{ recValue(r) }}</span>
          </li>
        </ul>
        <p v-else class="empty">Records appear after your first logged sets.</p>
      </section>
      <section class="card" aria-label="Bodyweight">
        <div class="flex items-center justify-between">
          <h2 class="h">Bodyweight</h2>
          <button class="chip" @click="ui.open('fitBody', {})"><span class="ms text-[15px]">add</span>Log</button>
        </div>
        <template v-if="bw.length">
          <b class="text-[1.4em] font-[680] tabular-nums">{{ fmtWeight(bw[0].unit === 'lb' ? bw[0].value * 0.45359237 : bw[0].value, unit) }}</b>
          <span class="text-[.82em] text-text2">{{ relDate(bw[0].measured_at.slice(0, 10)) }}{{ bwDelta != null ? ` · ${bwDelta > 0 ? '+' : ''}${fromKg(bwDelta, unit)} ${unit} since the one before` : '' }}</span>
        </template>
        <p v-else class="empty">No weigh-ins yet.</p>
      </section>
    </div>
  </ScrollArea>
</template>

<style scoped>
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.hero {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  background: color-mix(in oklch, var(--accent) 10%, var(--fill));
}
.h {
  margin: 0;
  font-size: 0.95em;
  font-weight: 650;
}
.tile {
  gap: 4px;
}
.tile b {
  font-size: 1.35em;
  font-weight: 680;
  font-variant-numeric: tabular-nums;
}
.sub {
  font-size: 0.76em;
  color: var(--text3);
}
.day {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 0;
  border-radius: 12px;
}
.day.now {
  background: var(--accent-soft);
}
.mbar {
  display: block;
  height: 8px;
  border-radius: 4px;
  background: var(--accent);
}
.empty {
  margin: 0;
  padding: 18px 8px;
  text-align: center;
  font-size: 0.86em;
  color: var(--text3);
}
</style>
