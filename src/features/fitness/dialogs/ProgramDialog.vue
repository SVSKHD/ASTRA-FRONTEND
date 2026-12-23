<script setup lang="ts">
/** A weekly program: a routine (or rest) per weekday; schedule it for a number of weeks into Calendar. */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'
import { addDaysIso, mondayOf } from '../engine'
import type { Program } from '../types'

const props = withDefaults(defineProps<{ id?: string; scheduleNow?: boolean }>(), { id: '', scheduleNow: false })
const ui = useUi()
const fit = useFitness()
const orig = computed(() => (props.id ? fit.programs.find((p) => p.id === props.id) ?? null : null))
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const f = reactive({
  name: orig.value?.name ?? '',
  kind: (orig.value?.kind ?? 'custom') as Program['kind'],
  days: DAYS.map((_, i) => orig.value?.schedule.find((d) => d.weekday === i)?.routine_id ?? ''),
  minRest: orig.value?.rest_policy?.min_rest_days_same_muscle ?? 1,
  from: addDaysIso(mondayOf(fit.todayIso()), 7),
  weeks: 4,
  calendar: true,
})
const options = computed(() => [{ value: '', label: 'Rest day', icon: 'bedtime' }, ...fit.routines.map((r) => ({ value: r.id, label: r.name, icon: 'list_alt' }))])
const KINDS = [{ value: 'custom', label: 'Custom' }, { value: 'ppl', label: 'Push · Pull · Legs' }, { value: 'upper_lower', label: 'Upper · Lower' }, { value: 'full_body', label: 'Full body' }]
const err = ref('')
const busy = ref(false)
async function save(andSchedule: boolean) {
  err.value = ''
  if (!f.name.trim()) return void (err.value = 'Name the program')
  if (!f.days.some(Boolean)) return void (err.value = 'Put a routine on at least one day')
  if (andSchedule && !(f.weeks >= 1 && f.weeks <= 26)) return void (err.value = 'Schedule 1 to 26 weeks')
  busy.value = true
  const p = await fit.saveProgram({ ...(orig.value ?? {}), name: f.name.trim(), kind: f.kind, weeks: f.weeks, starts_on: f.from, active: true, schedule: f.days.map((r, i) => ({ weekday: i, routine_id: r || null })), rest_policy: { min_rest_days_same_muscle: f.minRest } })
  if (p && andSchedule) await fit.scheduleProgram(p, f.from, f.weeks, f.calendar)
  busy.value = false
  if (p) ui.close('fitProgram')
}
</script>

<template>
  <GlassDialog name="fitProgram" :label="orig ? 'Program' : 'New program'" icon="event_repeat" size="M">
    <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
      <label class="flex flex-col gap-1.5"><span class="label">Name</span><input v-model="f.name" class="field" maxlength="120" autocomplete="off" placeholder="Push · Pull · Legs" /></label>
      <div class="flex flex-col gap-1.5"><span class="label">Kind</span><MenuSelect v-model="f.kind" label="Kind" :options="KINDS" /></div>
    </div>
    <div class="flex flex-col gap-2">
      <span class="label">Each week</span>
      <div v-for="(d, i) in DAYS" :key="d" class="grid grid-cols-[6.5em_minmax(0,1fr)] items-center gap-2">
        <span class="text-[.9em]">{{ d }}</span>
        <MenuSelect v-model="f.days[i]" :label="d" :options="options" />
      </div>
    </div>
    <div class="flex flex-col gap-2 rounded-r2 border border-sep p-3">
      <span class="label">Put it on the calendar</span>
      <div class="grid grid-cols-2 gap-3">
        <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Starting</span><input v-model="f.from" type="date" class="field" /></label>
        <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Weeks</span><input v-model.number="f.weeks" type="number" min="1" max="26" inputmode="numeric" class="field" /></label>
      </div>
      <CheckBox v-model="f.calendar">Show the workouts in Calendar</CheckBox>
      <span class="text-[.76em] text-text3">Days you've already planned are kept. Rest days are scheduled too.</span>
    </div>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <button v-if="orig" class="btn btn-quiet text-bad" @click="(fit.deleteProgram(orig.id), close())">Delete</button>
      <span v-else />
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-quiet" :disabled="busy" @click="save(false)">Save</button>
        <button class="btn btn-primary" :disabled="busy" @click="save(true)">{{ busy ? 'Saving…' : 'Save and schedule' }}</button>
      </div>
    </template>
  </GlassDialog>
</template>
