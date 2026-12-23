<script setup lang="ts">
/** Add saved places to a trip (several at once), to a chosen day or Unscheduled; or paste a new one. */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { fmtDate } from '@/lib/date'
import PlaceCard from '../PlaceCard.vue'
import { emptyFilter, filterPlaces, tripDays } from '../engine'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ tripId: string; day?: string | null }>(), { day: null })
const ui = useUi()
const pl = usePlaces()
const d = computed(() => pl.details[props.tripId])
const q = ref('')
const picked = ref<Set<string>>(new Set())
const day = ref(props.day ?? '')
const busy = ref(false)
const inTrip = computed(() => new Set(d.value?.stops.map((s) => s.place_id) ?? []))
const list = computed(() => filterPlaces(pl.places, { ...emptyFilter(), q: q.value }).filter((p) => !inTrip.value.has(p.id)))
const dayOptions = computed(() => [{ value: '', label: 'Unscheduled' }, ...(d.value ? tripDays(d.value).map((x) => ({ value: x, label: fmtDate(x) })) : [])])
function toggle(id: string) {
  const s = new Set(picked.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  picked.value = s
}
async function add() {
  busy.value = true
  await pl.addStops(props.tripId, [...picked.value].map((id) => ({ place_id: id, day: day.value || null })))
  busy.value = false
  ui.close('tripAddPlaces')
}
function paste() {
  ui.close('tripAddPlaces')
  ui.open('placeAdd', { tripId: props.tripId, day: day.value || null })
}
</script>

<template>
  <GlassDialog name="tripAddPlaces" label="Add places" :subtitle="d?.name" icon="add_location_alt" size="M" tall>
    <div class="flex flex-wrap items-center gap-2">
      <label class="srch">
        <span class="ms text-[19px] text-text3" aria-hidden="true">search</span>
        <input v-model="q" type="search" class="min-w-0 flex-1 border-0 bg-transparent text-text outline-none" placeholder="Search your saved places" aria-label="Search your saved places" autocomplete="off" />
      </label>
      <button class="btn btn-quiet" @click="paste"><span class="ms text-[18px]">add_link</span>New from a link</button>
    </div>
    <p v-if="!list.length" class="m-0 text-text2">{{ pl.places.length ? 'Every saved place is already in this trip.' : 'You haven’t saved any places yet.' }}</p>
    <div v-else class="flex flex-col" role="list">
      <PlaceCard v-for="p in list" :key="p.id" role="listitem" :p="p" layout="row" selectable :selected="picked.has(p.id)" :sub="p.address ?? ''" @select="toggle(p.id)" />
    </div>
    <template #footer="{ close }">
      <div class="flex min-w-[150px] flex-col gap-1"><MenuSelect v-model="day" label="Day" :options="dayOptions" /></div>
      <span class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="!picked.size || busy" @click="add">{{ busy ? 'Adding…' : `Add ${picked.size || ''}` }}</button>
      </span>
    </template>
  </GlassDialog>
</template>

<style scoped>
.srch {
  display: flex;
  height: 40px;
  min-width: 0;
  flex: 1 1 200px;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  background: var(--fill);
  padding: 0 12px;
}
</style>
