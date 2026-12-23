<script setup lang="ts">
/** Schedule a workout (or a rest day) on a day; it also goes into Calendar, and optionally Todo with a reminder. */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'

const props = withDefaults(defineProps<{ day?: string; routineId?: string }>(), { day: '', routineId: '' })
const ui = useUi()
const fit = useFitness()
const f = reactive({
  kind: 'workout' as 'workout' | 'rest',
  day: props.day || fit.todayIso(),
  time: '',
  routineId: props.routineId || fit.routines[0]?.id || '',
  calendar: true,
  todo: true,
  reminder: true,
})
const options = computed(() => fit.routines.map((r) => ({ value: r.id, label: r.name, icon: 'list_alt' })))
const err = ref('')
const busy = ref(false)
async function save() {
  err.value = ''
  if (!f.day) return void (err.value = 'Choose a day')
  if (f.kind === 'workout' && !f.routineId) return void (err.value = 'Choose a routine (create one in Plan first)')
  busy.value = true
  const s = await fit.scheduleWorkout({ day: f.day, routineId: f.kind === 'workout' ? f.routineId : null, time: f.time || null, kind: f.kind, calendar: f.calendar, todo: f.kind === 'workout' && f.todo, reminder: f.kind === 'workout' && f.todo && f.reminder && !!f.time })
  busy.value = false
  if (s) ui.close('fitSchedule')
}
</script>

<template>
  <GlassDialog name="fitSchedule" label="Schedule" title="Schedule" icon="event" size="S">
    <SegmentedControl v-model="f.kind" label="What" :options="[{ k: 'workout', l: 'Workout' }, { k: 'rest', l: 'Rest day' }]" />
    <div class="grid grid-cols-2 gap-3">
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Day</span><input v-model="f.day" type="date" class="field" /></label>
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Time (optional)</span><input v-model="f.time" type="time" class="field" /></label>
    </div>
    <div v-if="f.kind === 'workout'" class="flex flex-col gap-1.5">
      <span class="label">Routine</span>
      <MenuSelect v-if="options.length" v-model="f.routineId" label="Routine" :options="options" />
      <p v-else class="m-0 text-[.86em] text-text2">No routines yet. Create one in Plan.</p>
    </div>
    <div class="flex flex-col gap-2.5">
      <CheckBox v-model="f.calendar">Show it in Calendar</CheckBox>
      <template v-if="f.kind === 'workout'">
        <CheckBox v-model="f.todo">Add a to-do with the exercises</CheckBox>
        <CheckBox v-model="f.reminder" :disabled="!f.todo || !f.time" class="pl-8">{{ f.time ? 'Remind me at the time' : 'Remind me (set a time first)' }}</CheckBox>
      </template>
    </div>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <span />
      <div class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="busy" @click="save">{{ busy ? 'Saving…' : 'Schedule' }}</button>
      </div>
    </template>
  </GlassDialog>
</template>
