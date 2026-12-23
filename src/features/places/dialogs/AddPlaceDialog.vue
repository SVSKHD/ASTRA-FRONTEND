<script setup lang="ts">
/**
 * Add a place: paste a Google Maps link (Aureon resolves it), or search, or type it in by hand.
 * Nothing is saved until the person sees the preview and taps Save. A place already saved is
 * shown as such (duplicates are refused by Aureon too). When no provider is set up, the name and
 * location parsed from the link prefill the manual form.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import Carousel from '@/components/ui/Carousel.vue'
import { useUi } from '@/stores/ui'
import { PlacesError } from '@/services/places'
import PlacePhoto from '../PlacePhoto.vue'
import { CATEGORY_LABEL } from '../labels'
import { looksLikeMapsLink } from '../engine'
import { PLACE_CATEGORIES, type ManualPlace, type PlacePreview } from '../types'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ initial?: string; tripId?: string; day?: string | null }>(), { initial: '', tripId: '', day: null })
const ui = useUi()
const pl = usePlaces()

const q = ref(props.initial)
const phase = ref<'input' | 'working' | 'results' | 'preview' | 'manual'>('input')
const err = ref('')
const results = ref<PlacePreview[]>([])
const preview = ref<PlacePreview | null>(null)
const favorite = ref(false)
const cols = ref<string[]>([])
const notes = ref('')
const saving = ref(false)
const manual = ref<ManualPlace & { lat: number | null; lng: number | null }>({ name: '', category: 'attraction', address: '', lat: null, lng: null, maps_url: null })
let ctrl: AbortController | null = null

const isLink = computed(() => looksLikeMapsLink(q.value))
const dup = computed(() => (preview.value?.duplicate_of ? pl.place(preview.value.duplicate_of) : null))
const catOptions = PLACE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))
const trip = computed(() => pl.trip(props.tripId))

async function go() {
  const v = q.value.trim()
  if (!v) return
  err.value = ''
  ctrl?.abort()
  ctrl = new AbortController()
  phase.value = 'working'
  try {
    if (/^https?:\/\//i.test(v)) {
      if (!isLink.value) throw new PlacesError('Only Google Maps links are accepted. Search by name instead.', 400, 'url_not_allowed')
      const r = await pl.resolve(v, ctrl.signal)
      showPreview(r.preview)
    } else {
      const r = await pl.search(v, null, ctrl.signal)
      results.value = r.items
      phase.value = 'results'
      if (!r.items.length) err.value = 'Nothing found. Try another name, or add it by hand.'
    }
  } catch (e) {
    if (e instanceof PlacesError && e.code === 'aborted') return void (phase.value = 'input')
    const d = e instanceof PlacesError ? e.detail : null
    const parsed = (d?.parsed ?? null) as { name?: string; lat?: number; lng?: number; maps_url?: string } | null
    err.value = e instanceof PlacesError ? e.message : 'Couldn’t read that link.'
    if (parsed && (parsed.name || parsed.lat != null)) {
      manual.value = { ...manual.value, name: parsed.name ?? '', lat: parsed.lat ?? null, lng: parsed.lng ?? null, maps_url: parsed.maps_url ?? v }
      phase.value = 'manual'
    } else phase.value = 'input'
  }
}
function showPreview(p: PlacePreview) {
  preview.value = p
  phase.value = 'preview'
}
function cancel() {
  ctrl?.abort()
  phase.value = 'input'
}
function toggleCol(id: string) {
  cols.value = cols.value.includes(id) ? cols.value.filter((x) => x !== id) : [...cols.value, id]
}
async function save(thenTrip = false) {
  saving.value = true
  let body: { manual: ManualPlace } | { preview: PlacePreview }
  if (phase.value === 'manual') {
    const m = { ...manual.value, name: manual.value.name.trim(), address: manual.value.address?.trim() || null }
    if (!m.name) {
      saving.value = false
      return void (err.value = 'Give the place a name')
    }
    body = { manual: m }
  } else body = { preview: preview.value! }
  const p = await pl.savePlace({ ...body, notes: notes.value.trim(), favorite: favorite.value, collection_ids: cols.value })
  saving.value = false
  if (!p) return
  ui.close('placeAdd')
  if (props.tripId) await pl.addStops(props.tripId, [{ place_id: p.id, day: props.day }])
  else if (thenTrip) ui.open('placeToTrip', { placeIds: [p.id] })
}
function openDup() {
  if (!dup.value) return
  ui.close('placeAdd')
  ui.open('place', { id: dup.value.id })
}
onMounted(() => {
  if (props.initial.trim()) void go()
})
onBeforeUnmount(() => ctrl?.abort())
</script>

<template>
  <GlassDialog name="placeAdd" label="Add a place" :subtitle="trip ? `To ${trip.name}` : ''" icon="add_location_alt" size="M" tall>
    <form class="flex gap-2" @submit.prevent="go">
      <label class="min-w-0 flex-1">
        <span class="sr-only">Google Maps link or place name</span>
        <input v-model="q" class="field w-full" placeholder="Paste a Google Maps link, or type a name" autocomplete="off" spellcheck="false" enterkeyhint="search" :disabled="phase === 'working'" />
      </label>
      <button v-if="phase !== 'working'" class="btn btn-primary" type="submit" :disabled="!q.trim()">{{ isLink ? 'Look up' : 'Search' }}</button>
      <button v-else class="btn btn-quiet" type="button" @click="cancel">Stop</button>
    </form>
    <p class="m-0 -mt-2 text-[.8em] text-text3">Links from the Maps app’s Share button work (maps.app.goo.gl). Details come from {{ pl.providers?.google.configured ? 'Google Maps' : 'OpenStreetMap' }} through Aureon.</p>
    <p v-if="err" role="alert" class="m-0 text-[.88em] text-bad">{{ err }}</p>

    <div v-if="phase === 'working'" class="flex items-center gap-3 text-text2" role="status"><span class="ms spin text-accent">progress_activity</span>{{ isLink ? 'Reading the link…' : 'Searching…' }}</div>

    <!-- search results -->
    <ul v-if="phase === 'results' && results.length" class="m-0 flex list-none flex-col p-0" aria-label="Search results">
      <li v-for="(r, i) in results" :key="i">
        <button class="res" type="button" @click="showPreview(r)">
          <PlacePhoto :src="r.photos[0]?.url ?? null" alt="" :category="r.category" ratio="1 / 1" />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-[650]">{{ r.name }}</span>
            <span class="block truncate text-[.8em] text-text2">{{ [CATEGORY_LABEL[r.category], r.address].filter(Boolean).join(' · ') }}</span>
          </span>
          <span v-if="r.duplicate_of" class="chip cursor-default !h-6">Saved</span>
        </button>
      </li>
    </ul>

    <!-- preview -->
    <template v-if="phase === 'preview' && preview">
      <Carousel v-if="preview.photos.length > 1" label="Photos" :count="preview.photos.length" snap="center" :gap="8">
        <figure v-for="(ph, i) in preview.photos" :key="i" data-snap class="m-0 w-[82%] max-w-[420px]">
          <PlacePhoto :src="ph.url" :alt="`${preview.name}, photo ${i + 1}`" :category="preview.category" :credit="ph.attribution" ratio="16 / 10" rounded="rounded-r2" :eager="i === 0" />
        </figure>
      </Carousel>
      <PlacePhoto v-else :src="preview.photos[0]?.url ?? null" :alt="preview.name" :category="preview.category" :credit="preview.photos[0]?.attribution ?? null" ratio="16 / 9" rounded="rounded-r2" eager />
      <div class="flex flex-col gap-1">
        <span class="text-[1.15em] font-[680]">{{ preview.name }}</span>
        <span class="text-[.86em] text-text2">{{ CATEGORY_LABEL[preview.category] }}<template v-if="preview.rating != null"> · ★ {{ preview.rating.toFixed(1) }}<template v-if="preview.rating_count"> ({{ preview.rating_count.toLocaleString() }})</template></template></span>
        <span v-if="preview.address" class="text-[.86em] text-text2">{{ preview.address }}</span>
        <span v-if="preview.confidence !== 'exact'" class="text-[.8em] text-warn">{{ preview.confidence === 'nearby' ? 'Closest match to the link; check it’s the right place.' : 'Only the name and location could be read from the link.' }}</span>
        <span v-if="preview.attribution" class="text-[.74em] text-text3">{{ preview.attribution }}</span>
      </div>
      <div v-if="dup" class="dup" role="status">
        <span class="ms text-[19px]">bookmark</span>
        <span class="min-w-0 flex-1">You’ve already saved {{ dup.name }}.</span>
        <button class="btn btn-quiet" @click="openDup">Open it</button>
      </div>
      <template v-else>
        <CheckBox v-model="favorite">Add to favourites</CheckBox>
        <div v-if="pl.collections.length" class="flex flex-wrap gap-1.5" role="group" aria-label="Collections">
          <button v-for="c in pl.collections" :key="c.id" class="chip" :aria-pressed="cols.includes(c.id)" @click="toggleCol(c.id)"><span class="ms text-[15px]">{{ c.icon ?? 'bookmarks' }}</span>{{ c.name }}</button>
        </div>
        <label class="flex flex-col gap-1.5">
          <span class="label">Your notes</span>
          <textarea v-model="notes" rows="2" class="field !h-auto py-2.5" placeholder="Why you want to go, what to try…" />
        </label>
      </template>
    </template>

    <!-- by hand -->
    <template v-if="phase === 'manual'">
      <label class="flex flex-col gap-1.5"><span class="label">Name</span><input v-model="manual.name" class="field" autocomplete="off" /></label>
      <div class="flex flex-col gap-1.5"><span class="label">Type</span><MenuSelect v-model="manual.category" label="Type" :options="catOptions" /></div>
      <label class="flex flex-col gap-1.5"><span class="label">Address (optional)</span><input v-model="manual.address" class="field" autocomplete="off" /></label>
      <p v-if="manual.lat != null" class="m-0 text-[.8em] text-text2">Location from the link: {{ manual.lat.toFixed(5) }}, {{ manual.lng?.toFixed(5) }}</p>
      <CheckBox v-model="favorite">Add to favourites</CheckBox>
      <label class="flex flex-col gap-1.5"><span class="label">Your notes</span><textarea v-model="notes" rows="2" class="field !h-auto py-2.5" /></label>
    </template>

    <button v-if="phase === 'input' || phase === 'results'" class="btn btn-quiet self-start" @click="(phase = 'manual'), (manual.name = isLink ? '' : q.trim())"><span class="ms text-[18px]">edit</span>Add by hand</button>

    <template #footer="{ close }">
      <button class="btn btn-quiet" @click="close">Cancel</button>
      <span class="flex gap-2">
        <button v-if="!tripId && ((phase === 'preview' && !dup) || phase === 'manual')" class="btn btn-quiet" :disabled="saving" @click="save(true)">Save &amp; add to trip</button>
        <button class="btn btn-primary" :disabled="saving || !((phase === 'preview' && !dup) || phase === 'manual')" @click="save()">{{ saving ? 'Saving…' : tripId ? 'Save & add' : 'Save' }}</button>
      </span>
    </template>
  </GlassDialog>
</template>

<style scoped>
.res {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
  border: 0;
  border-radius: var(--r2);
  background: transparent;
  padding: 8px;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.res:hover {
  background: var(--hover);
}
.res :deep(.ph) {
  width: 48px;
  flex: none;
  border-radius: 10px;
}
.dup {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: var(--r2);
  background: var(--fill);
  padding: 8px 8px 8px 12px;
}
.spin {
  animation: sp 1s linear infinite;
}
@keyframes sp {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
