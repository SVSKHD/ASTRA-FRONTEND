<script setup lang="ts">
/**
 * A saved place, Notes-style: full-width photo gallery (swipe; credits on each photo), name,
 * category, location, rating and opening hours only as the provider gave them, your notes,
 * favourite / visited, collections, linked notes, and the actions (trip, schedule, Maps,
 * directions, refresh, archive, delete). A bottom sheet on phones (GlassDialog).
 */
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import Carousel from '@/components/ui/Carousel.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useActions } from '@/features/actions'
import { fmtDate, fmtStamp } from '@/lib/date'
import PlacePhoto from '../PlacePhoto.vue'
import { CATEGORY_LABEL } from '../labels'
import { directionsLink, mapsLink } from '../engine'
import { usePlaces } from '../store'

const props = defineProps<{ id: string }>()
const ui = useUi()
const ws = useWorkspace()
const pl = usePlaces()
const p = computed(() => pl.place(props.id))
onMounted(() => {
  pl.focusPlace = props.id
  if (!p.value) void pl.load()
})
onBeforeUnmount(() => {
  if (pl.focusPlace === props.id) pl.focusPlace = null
})

const gal = ref<InstanceType<typeof Carousel> | null>(null)
const cur = ref(0)
const notes = ref(p.value?.notes ?? '')
watch(() => p.value?.notes, (v) => (notes.value = v ?? ''))
function saveNotes() {
  if (p.value && notes.value !== p.value.notes) void pl.patchPlace(p.value.id, { notes: notes.value })
}
const linkedNotes = computed(() => (p.value?.note_ids ?? []).map((id) => ws.notes.find((n) => n.id === id)).filter((n) => !!n))
const cols = computed(() => pl.collections.filter((c) => p.value?.collection_ids.includes(c.id)))
const trips = computed(() => pl.trips.filter((t) => p.value?.trip_ids.includes(t.id)))
const today = new Date().getDay()
// Google gives Monday first; show today's line first
const hours = computed(() => {
  const w = p.value?.opening_hours?.weekday_text ?? []
  if (w.length !== 7) return w
  const i = (today + 6) % 7
  return [...w.slice(i), ...w.slice(0, i)]
})
const maps = computed(() => (p.value ? mapsLink(p.value) : null))
function linkNotes() {
  if (!p.value) return
  ui.open('notePick', { taskId: 'new', label: p.value.name, selected: p.value.note_ids, onAttach: (ids: string[]) => ids.forEach((n) => void pl.linkNote('place', props.id, n, true)) })
}
function newNote() {
  if (!p.value) return
  useActions().newNote({ title: p.value.name, onCreated: (n) => void pl.linkNote('place', props.id, n, true) })
}
function more(e: MouseEvent) {
  const x = p.value
  if (!x) return
  ui.openMenu(e, [
    { icon: 'refresh', label: 'Refresh details', disabled: x.provider === 'manual', run: () => void pl.refreshPlace(x) },
    { icon: 'push_pin', label: x.pinned ? 'Unpin' : 'Pin to top', run: () => void pl.togglePin(x) },
    { icon: 'bookmarks', label: 'Collections…', run: () => ui.open('placeCollections', { placeId: x.id }) },
    { sep: true },
    { icon: x.archived ? 'unarchive' : 'archive', label: x.archived ? 'Restore' : 'Archive', run: () => void pl.setArchived(x, !x.archived) },
    { icon: 'delete', label: 'Delete', danger: true, run: () => ui.open('placesConfirm', { kind: 'place', id: x.id }) },
  ])
}
</script>

<template>
  <GlassDialog name="place" :label="p?.name ?? 'Place'" size="M" tall :scroll="true" body-class="flex flex-col gap-4 pb-[18px]">
    <template #header="{ close }">
      <div class="hd">
        <span class="min-w-0 flex-1 truncate pl-1 text-[1.05em] font-[680]">{{ p?.name ?? 'Place' }}</span>
        <button class="icon-btn" :aria-label="p?.favorite ? 'Remove from favourites' : 'Add to favourites'" :aria-pressed="!!p?.favorite" :disabled="!p" @click="p && pl.toggleFavorite(p)"><span class="ms text-[21px]" :class="{ fill: p?.favorite }">favorite</span></button>
        <button class="icon-btn" aria-label="More" :disabled="!p" @click="more"><span class="ms text-[21px]">more_horiz</span></button>
        <button aria-label="Close" data-tip="Close" class="close-btn" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <p v-if="!p" class="m-0 px-4 text-text2">{{ pl.status === 'loading' ? 'Loading…' : 'This place isn’t saved any more.' }}</p>
    <template v-else>
      <!-- gallery -->
      <div v-if="p.photos.length > 1" class="flex flex-col gap-2">
        <Carousel ref="gal" label="Photos" :count="p.photos.length" snap="center" :gap="0" :buttons="!ui.mobile" @index="(i) => (cur = i)">
          <figure v-for="(ph, i) in p.photos" :key="ph.key" data-snap class="m-0 w-full">
            <PlacePhoto :src="pl.photoUrl(p, i, 1200)" :alt="`${p.name}, photo ${i + 1} of ${p.photos.length}`" :category="p.category" :credit="ph.attribution" ratio="16 / 10" :eager="i === 0" />
          </figure>
        </Carousel>
        <div class="dots" role="tablist" aria-label="Photo">
          <button v-for="(ph, i) in p.photos" :key="ph.key" role="tab" :aria-selected="i === cur" :aria-label="`Photo ${i + 1}`" @click="gal?.go(i)" />
        </div>
      </div>
      <PlacePhoto v-else :src="pl.photoUrl(p, 0, 1200)" :alt="p.name" :category="p.category" :credit="p.photos[0]?.attribution ?? null" ratio="16 / 10" eager />

      <div class="flex flex-col gap-4 px-4">
        <div class="flex flex-col gap-1">
          <span class="text-[.86em] text-text2">{{ CATEGORY_LABEL[p.category] }}<template v-if="p.rating != null"> · ★ {{ p.rating.toFixed(1) }}<template v-if="p.rating_count"> ({{ p.rating_count.toLocaleString() }} reviews)</template></template></span>
          <span v-if="p.address" class="flex items-start gap-1.5 text-[.9em]"><span class="ms mt-0.5 text-[17px] text-text3">location_on</span>{{ p.address }}</span>
          <span v-if="p.visited" class="flex items-center gap-1.5 text-[.86em] text-ok"><span class="ms text-[17px]">where_to_vote</span>Visited {{ p.last_visited_on ? fmtDate(p.last_visited_on) : '' }}{{ p.visit_count > 1 ? ` · ${p.visit_count} times` : '' }}</span>
          <span v-if="p.provider_stale" class="text-[.8em] text-warn">These details are out of date. Refresh to get the current ones.</span>
        </div>

        <!-- actions -->
        <div class="acts">
          <button class="btn btn-primary" @click="ui.open('placeToTrip', { placeIds: [p.id] })"><span class="ms text-[18px]">luggage</span>Add to trip</button>
          <button class="btn btn-quiet" @click="ui.open('placeToTrip', { placeIds: [p.id], schedule: true })"><span class="ms text-[18px]">event</span>Schedule a visit</button>
          <a v-if="maps" class="btn btn-quiet" :href="maps" target="_blank" rel="noopener noreferrer"><span class="ms text-[18px]">map</span>Open in Maps</a>
          <a class="btn btn-quiet" :href="directionsLink(p)" target="_blank" rel="noopener noreferrer"><span class="ms text-[18px]">directions</span>Directions</a>
          <button class="btn btn-quiet" @click="p.visited ? pl.unmarkVisited(p) : pl.markVisited(p)"><span class="ms text-[18px]">where_to_vote</span>{{ p.visited ? 'Not visited' : 'Mark visited' }}</button>
        </div>

        <section v-if="hours.length" aria-label="Opening hours">
          <span class="label">Opening hours</span>
          <ul class="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-[.88em]">
            <li v-for="(h, i) in hours" :key="i" :class="i === 0 ? 'font-[650]' : 'text-text2'">{{ h }}</li>
          </ul>
        </section>

        <div v-if="p.website || p.phone" class="flex flex-wrap gap-2">
          <a v-if="p.website" class="chip" :href="p.website" target="_blank" rel="noopener noreferrer"><span class="ms text-[15px]">language</span>Website</a>
          <span v-if="p.phone" class="chip cursor-default select-text"><span class="ms text-[15px]">call</span>{{ p.phone }}</span>
        </div>

        <label class="flex flex-col gap-1.5">
          <span class="label">Your notes</span>
          <textarea v-model="notes" rows="3" class="field !h-auto py-2.5" placeholder="Why you want to go, what to try…" @blur="saveNotes" />
        </label>

        <section v-if="cols.length || trips.length" class="flex flex-wrap gap-1.5" aria-label="In collections and trips">
          <button v-for="c in cols" :key="c.id" class="chip" @click="ui.open('placeCollections', { placeId: p.id })"><span class="ms text-[15px]">{{ c.icon ?? 'bookmarks' }}</span>{{ c.name }}</button>
          <button v-for="t in trips" :key="t.id" class="chip" @click="ui.open('trip', { id: t.id })"><span class="ms text-[15px]">luggage</span>{{ t.name }}</button>
        </section>

        <section aria-label="Linked notes" class="flex flex-col gap-1.5">
          <div class="flex items-center gap-2">
            <span class="label flex-1">Notes</span>
            <button class="chip" @click="linkNotes"><span class="ms text-[15px]">link</span>Link notes</button>
            <button class="chip" @click="newNote"><span class="ms text-[15px]">note_add</span>New note</button>
          </div>
          <div v-for="n in linkedNotes" :key="n!.id" class="nrow">
            <button class="nopen" @click="useActions().openNote(n!.id)"><span class="ms text-[18px] text-text3">description</span><span class="min-w-0 flex-1 truncate">{{ n!.title || 'Untitled note' }}</span></button>
            <button class="icon-btn !h-8 !w-8" :aria-label="`Unlink ${n!.title || 'note'}`" @click="pl.linkNote('place', p.id, n!.id, false)"><span class="ms text-[16px]">link_off</span></button>
          </div>
        </section>

        <p class="m-0 text-[.74em] text-text3">
          {{ p.attribution || (p.provider === 'manual' ? 'Added by hand' : '') }}<template v-if="p.refreshed_at"> · Details refreshed {{ fmtStamp(p.refreshed_at.slice(0, 16)) }}</template>
        </p>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.hd {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--sep);
  padding: 10px 12px 10px 16px;
}
.fill {
  font-variation-settings: 'FILL' 1;
  color: var(--bad);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dots {
  display: flex;
  justify-content: center;
  gap: 6px;
}
.dots button {
  height: 7px;
  width: 7px;
  border: 0;
  border-radius: 99px;
  padding: 0;
  background: var(--text3);
  opacity: 0.45;
  cursor: pointer;
}
.dots button[aria-selected='true'] {
  width: 18px;
  background: var(--accent);
  opacity: 1;
}
.nrow {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: 10px;
  background: var(--fill);
  padding: 2px 4px 2px 2px;
}
.nopen {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  padding: 6px 8px;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
</style>
