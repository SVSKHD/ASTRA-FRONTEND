<script setup lang="ts">
/**
 * Add one or more saved places to a trip, Unscheduled unless the person picks a day (and a time).
 * `schedule` opens with the day picker emphasised ("Schedule a visit"). No date is ever chosen for them.
 */
import { computed, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { fmtDate } from '@/lib/date'
import { isTime, tripDays, tripRange } from '../engine'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ placeIds: string[]; tripId?: string; schedule?: boolean }>(), { tripId: '', schedule: false })
const ui = useUi()
const pl = usePlaces()
void pl.load()

const live = computed(() => pl.trips.filter((t) => t.status === 'planned' || t.status === 'active'))
const tripId = ref(props.tripId || live.value[0]?.id || '')
watch(live, (l) => {
  if (!tripId.value && l[0]) tripId.value = l[0].id
})
const t = computed(() => pl.trip(tripId.value))
const day = ref<string>('')
const time = ref('')
const err = ref('')
const busy = ref(false)
const dayOptions = computed(() => [{ value: '', label: 'Unscheduled' }, ...(t.value ? tripDays(t.value).map((d) => ({ value: d, label: fmtDate(d) })) : [])])
const tripOptions = computed(() => live.value.map((x) => ({ value: x.id, label: x.name, icon: 'luggage' })))
const names = computed(() => props.placeIds.map((id) => pl.place(id)?.name).filter(Boolean))
watch(tripId, () => (day.value = ''))

async function add() {
  err.value = ''
  if (!t.value) return void (err.value = 'Choose a trip, or create one')
  if (time.value && !isTime(time.value)) return void (err.value = 'That time isn’t valid')
  if (time.value && !day.value) return void (err.value = 'Pick a day for that time, or clear the time')
  busy.value = true
  const already = new Set(pl.details[t.value.id]?.stops.map((s) => s.place_id) ?? [])
  const ids = props.placeIds.filter((id) => !already.has(id))
  const out = await pl.addStops(t.value.id, ids.map((id) => ({ place_id: id, day: day.value || null, time: time.value || null })))
  busy.value = false
  if (out.length || !ids.length) {
    ui.close('placeToTrip')
    ui.toast(ids.length ? `Added to ${t.value.name}` : `Already in ${t.value.name}`, 'luggage')
  }
}
function newTrip() {
  ui.close('placeToTrip')
  ui.open('tripEdit', { placeIds: props.placeIds })
}
</script>

<template>
  <GlassDialog name="placeToTrip" :label="schedule ? 'Schedule a visit' : 'Add to a trip'" :subtitle="names.length === 1 ? names[0] : `${names.length} places`" icon="luggage" size="S">
    <p v-if="!live.length" class="m-0 text-text2">You have no planned trips yet.</p>
    <template v-else>
      <div class="flex flex-col gap-1.5"><span class="label">Trip</span><MenuSelect v-model="tripId" label="Trip" :options="tripOptions" /></div>
      <p v-if="t" class="m-0 -mt-2 text-[.8em] text-text2">{{ tripRange(t, fmtDate) }}</p>
      <div class="grid grid-cols-2 gap-3">
        <div class="flex min-w-0 flex-col gap-1.5"><span class="label">Day</span><MenuSelect v-model="day" label="Day" :options="dayOptions" /></div>
        <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Time (optional)</span><input v-model="time" type="time" class="field" :disabled="!day" /></label>
      </div>
      <p v-if="t && !t.start_date" class="m-0 text-[.8em] text-text2">This trip has flexible dates, so places go to Unscheduled. Set dates on the trip to plan days.</p>
    </template>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <button class="btn btn-quiet" @click="newTrip"><span class="ms text-[18px]">add</span>New trip</button>
      <span class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="busy || !live.length" @click="add">{{ busy ? 'Adding…' : 'Add' }}</button>
      </span>
    </template>
  </GlassDialog>
</template>
