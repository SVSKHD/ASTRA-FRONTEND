<script setup lang="ts">
/**
 * Create or edit a trip: name, destinations, dates (or flexible), description, notes, optional
 * starting place and cover. A new trip opened from selected places gets them as Unscheduled stops.
 */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useUi } from '@/stores/ui'
import { hasCoords, validateTrip } from '../engine'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ id?: string; placeIds?: string[] }>(), { id: '', placeIds: () => [] })
const ui = useUi()
const pl = usePlaces()
const orig = computed(() => pl.trip(props.id))
const o = orig.value
const f = reactive({
  name: o?.name ?? '',
  destinations: (o?.destinations ?? []).join(', '),
  flexible: o ? !o.start_date : false,
  start: o?.start_date ?? '',
  end: o?.end_date ?? '',
  description: o?.description ?? '',
  notes: o?.notes ?? '',
  startPlace: '' as string,
  cover: o?.cover_place_id ?? '',
})
const err = ref('')
const busy = ref(false)
const withCoords = computed(() => pl.places.filter((p) => !p.archived && hasCoords(p)))
const startOptions = computed(() => [{ value: '', label: o?.start_location ? o.start_location.name : 'None' }, ...withCoords.value.map((p) => ({ value: p.id, label: p.name, icon: 'place' }))])
const tripPlaces = computed(() => (o ? (pl.details[o.id]?.places ?? pl.places.filter((p) => p.trip_ids.includes(o.id))) : pl.places.filter((p) => props.placeIds.includes(p.id))))
const coverOptions = computed(() => [{ value: '', label: 'First place' }, ...tripPlaces.value.filter((p) => p.photos.length).map((p) => ({ value: p.id, label: p.name, icon: 'image' }))])

async function save() {
  const body = {
    name: f.name.trim(),
    destinations: f.destinations.split(',').map((s) => s.trim()).filter(Boolean),
    start_date: f.flexible ? null : f.start || null,
    end_date: f.flexible ? null : f.end || f.start || null,
    description: f.description.trim(),
    notes: f.notes,
    cover_place_id: f.cover || null,
    ...(f.startPlace ? (() => {
      const p = pl.place(f.startPlace)!
      return { start_location: { name: p.name, lat: p.lat!, lng: p.lng! } }
    })() : {}),
  }
  err.value = validateTrip(body) ?? ''
  if (err.value) return
  busy.value = true
  if (o) {
    const ok = await pl.patchTrip(o, body)
    busy.value = false
    if (ok) ui.close('tripEdit')
    return
  }
  const t = await pl.createTrip(body)
  if (t && props.placeIds.length) await pl.addStops(t.id, props.placeIds.map((id) => ({ place_id: id, day: null })))
  busy.value = false
  if (t) {
    ui.close('tripEdit')
    ui.open('trip', { id: t.id })
  }
}
</script>

<template>
  <GlassDialog name="tripEdit" :label="o ? 'Edit trip' : 'New trip'" icon="luggage" size="M">
    <label class="flex flex-col gap-1.5"><span class="label">Trip name</span><input v-model="f.name" class="field" placeholder="Hampi weekend" autocomplete="off" /></label>
    <label class="flex flex-col gap-1.5"><span class="label">Destinations</span><input v-model="f.destinations" class="field" placeholder="Hampi, Hospet" autocomplete="off" /></label>
    <CheckBox v-model="f.flexible">Flexible dates (no days yet)</CheckBox>
    <div v-if="!f.flexible" class="grid grid-cols-2 gap-3">
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Starts</span><input v-model="f.start" type="date" class="field" /></label>
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Ends</span><input v-model="f.end" type="date" class="field" :min="f.start || undefined" /></label>
    </div>
    <label class="flex flex-col gap-1.5"><span class="label">Description</span><textarea v-model="f.description" rows="2" class="field !h-auto py-2.5" /></label>
    <label class="flex flex-col gap-1.5"><span class="label">Notes</span><textarea v-model="f.notes" rows="3" class="field !h-auto py-2.5" placeholder="Tickets, stay, who’s coming…" /></label>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex min-w-0 flex-col gap-1.5"><span class="label">Starting from (optional)</span><MenuSelect v-model="f.startPlace" label="Starting from" :options="startOptions" /></div>
      <div v-if="coverOptions.length > 1" class="flex min-w-0 flex-col gap-1.5"><span class="label">Cover photo</span><MenuSelect v-model="f.cover" label="Cover photo" :options="coverOptions" /></div>
    </div>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <span />
      <span class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="busy" @click="save">{{ busy ? 'Saving…' : o ? 'Save' : 'Create trip' }}</button>
      </span>
    </template>
  </GlassDialog>
</template>
