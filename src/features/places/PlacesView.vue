<script setup lang="ts">
/**
 * Places to Visit (Timeline → Places): the paste-a-Maps-link box, then saved records in rows of
 * cards (upcoming trips, saved, favourites, collections, visited, unscheduled), or one grid / list
 * when searching, filtering or when the person picks it. Only real saved records; empty states
 * say what to do. Loads when first shown; no polling.
 */
import { computed, onMounted, ref } from 'vue'
import Carousel from '@/components/ui/Carousel.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { NEEDS_PLACES } from '@/services/places'
import PlaceCard from './PlaceCard.vue'
import TripCard from './TripCard.vue'
import PlacePhoto from './PlacePhoto.vue'
import { CATEGORY_LABEL } from './labels'
import { mapsLink } from './engine'
import { PLACE_CATEGORIES, type Collection, type Place, type Trip } from './types'
import { usePlaces } from './store'

const ui = useUi()
const pl = usePlaces()
onMounted(() => {
  pl.watchVisibility()
  void pl.load()
})

const paste = ref('')
function addFromBox() {
  ui.open('placeAdd', { initial: paste.value.trim() })
  paste.value = ''
}

const flat = computed(() => pl.view !== 'carousels' || !!pl.filter.q || !!pl.filter.category || !!pl.filter.collection || pl.filter.archived)
const empty = computed(() => pl.status === 'ready' && !pl.places.length && !pl.trips.length)
const catOptions = computed(() => [{ value: '', label: 'All types' }, ...PLACE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))])
const colOptions = computed(() => [{ value: '', label: 'All collections' }, ...pl.collections.map((c) => ({ value: c.id, label: c.name, icon: c.icon ?? 'bookmarks' }))])
const SORTS = [
  { value: 'recent', label: 'Recently saved' },
  { value: 'name', label: 'Name' },
  { value: 'rating', label: 'Rating' },
  { value: 'visited', label: 'Last visited' },
]
const VIEWS = [
  { k: 'carousels' as const, i: 'view_carousel', tip: 'Sections' },
  { k: 'grid' as const, i: 'grid_view', tip: 'Grid' },
  { k: 'list' as const, i: 'view_list', tip: 'List' },
]

const open = (p: Place) => ui.open('place', { id: p.id })
const openTrip = (t: Trip) => ui.open('trip', { id: t.id })
function placeMenu(e: MouseEvent, p: Place) {
  ui.openMenu(e, [
    { icon: 'open_in_full', label: 'Open', run: () => open(p) },
    { icon: 'luggage', label: 'Add to trip…', run: () => ui.open('placeToTrip', { placeIds: [p.id] }) },
    { icon: 'bookmarks', label: 'Collections…', run: () => ui.open('placeCollections', { placeId: p.id }) },
    { icon: 'favorite', label: p.favorite ? 'Remove from favourites' : 'Add to favourites', run: () => void pl.toggleFavorite(p) },
    { icon: 'push_pin', label: p.pinned ? 'Unpin' : 'Pin to top', run: () => void pl.togglePin(p) },
    { icon: 'where_to_vote', label: p.visited ? 'Not visited' : 'Mark visited today', run: () => void (p.visited ? pl.unmarkVisited(p) : pl.markVisited(p)) },
    ...(mapsLink(p) ? [{ icon: 'map', label: 'Open in Maps', run: () => window.open(mapsLink(p)!, '_blank', 'noopener') }] : []),
    { sep: true },
    { icon: p.archived ? 'unarchive' : 'archive', label: p.archived ? 'Restore' : 'Archive', run: () => void pl.setArchived(p, !p.archived) },
    { icon: 'delete', label: 'Delete', danger: true, run: () => ui.open('placesConfirm', { kind: 'place', id: p.id }) },
  ])
}
function onSelect(p: Place) {
  pl.toggleSelect(p.id)
}
function startSelect() {
  pl.selecting = true
}
function stopSelect() {
  pl.selecting = false
  pl.selected = new Set()
}
const selIds = computed(() => [...pl.selected])
function bulkMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { head: 'Add to collection' },
    ...pl.collections.map((c) => ({ icon: c.icon ?? 'bookmarks', label: c.name, run: () => void pl.bulk('add_to_collection', selIds.value, c.id) })),
    { icon: 'add', label: 'New collection…', run: () => ui.open('placeCollections', { placeIds: selIds.value }) },
    { sep: true },
    { icon: 'push_pin', label: 'Pin', run: () => void pl.bulk('pin') },
    { icon: 'heart_minus', label: 'Remove from favourites', run: () => void pl.bulk('unfavorite') },
    { icon: pl.filter.archived ? 'unarchive' : 'archive', label: pl.filter.archived ? 'Restore' : 'Archive', run: () => void pl.bulk(pl.filter.archived ? 'unarchive' : 'archive') },
  ])
}

const collectionCover = (c: Collection) => {
  const p = pl.place(c.cover_place_id) ?? pl.places.find((x) => x.collection_ids.includes(c.id) && x.photos.length) ?? null
  return { src: p ? pl.photoUrl(p, 0, 480) : null, cat: p?.category ?? 'other' }
}
function showCollection(c: Collection) {
  pl.filter = { ...pl.filter, collection: c.id }
}
function clearFilters() {
  pl.filter = { ...pl.filter, q: '', category: '', collection: '', archived: false }
}
const activeCollection = computed(() => (pl.filter.collection ? pl.collection(pl.filter.collection) : null))
const SECTIONS = computed(() => [
  { k: 'saved', t: 'Saved places', list: pl.shown, empty: 'Places you save show here.' },
  { k: 'fav', t: 'Favourites', list: pl.favourites, empty: '' },
  { k: 'visited', t: 'Visited', list: pl.visited, empty: '' },
  { k: 'unsched', t: 'Not in a trip yet', list: pl.unscheduled, empty: '' },
])
</script>

<template>
  <div class="relative flex h-full flex-col">
    <!-- not on this build / not on this server -->
    <div v-if="!pl.available" class="state">
      <span class="ms">travel_explore</span>
      <p class="m-0 font-[650]">Places needs your Aureon server</p>
      <p class="m-0 text-text2">Sign in to a Spasta account connected to Aureon to save places and plan trips.</p>
    </div>
    <div v-else-if="pl.missing" class="state" role="status">
      <span class="ms">system_update</span>
      <p class="m-0 font-[650]">Needs Aureon update</p>
      <p class="m-0 text-text2">{{ NEEDS_PLACES }}</p>
    </div>
    <ScrollArea v-else class="min-h-0 flex-1" content-class="flex flex-col gap-5 p-3 pb-28 md:p-4">
      <!-- paste a Maps link -->
      <form class="paste glass" @submit.prevent="addFromBox">
        <span class="ms text-[22px] text-accent" aria-hidden="true">add_location_alt</span>
        <label class="min-w-0 flex-1">
          <span class="sr-only">Paste a Google Maps link or search a place</span>
          <input v-model="paste" class="w-full border-0 bg-transparent text-[16px] text-text outline-none placeholder:text-text3" placeholder="Paste a Google Maps link, or search a place" autocomplete="off" spellcheck="false" enterkeyhint="go" />
        </label>
        <button class="btn btn-primary" type="submit"><span class="ms text-[18px]">add</span><span class="max-sm:hidden">Add place</span></button>
      </form>

      <p v-if="pl.offline" class="note" role="status"><span class="ms text-[17px]">cloud_off</span>You’re offline. What you see is from earlier; changes need a connection.</p>
      <p v-if="pl.providers && !pl.providers.google.configured" class="note"><span class="ms text-[17px]">info</span>Place details come from OpenStreetMap. Ratings and reliable opening hours need GOOGLE_MAPS_API_KEY in Aureon.</p>

      <!-- tools -->
      <div class="tools">
        <label class="search">
          <span class="ms text-[19px] text-text3" aria-hidden="true">search</span>
          <input v-model="pl.filter.q" type="search" class="min-w-0 flex-1 border-0 bg-transparent text-text outline-none" placeholder="Search your places" aria-label="Search your places" autocomplete="off" />
        </label>
        <MenuSelect v-model="pl.filter.category" variant="chip" label="Type" :options="catOptions" />
        <MenuSelect v-if="pl.collections.length" v-model="pl.filter.collection" variant="chip" label="Collection" :options="colOptions" />
        <MenuSelect v-model="pl.filter.sort" variant="chip" label="Sort" :options="SORTS" />
        <button class="chip" :aria-pressed="pl.filter.archived" @click="pl.filter.archived = !pl.filter.archived"><span class="ms text-[15px]">archive</span>Archived</button>
        <span class="flex-1" />
        <SegmentedControl v-model="pl.view" :options="VIEWS" label="Layout" small class="flex-none" />
        <button v-if="!pl.selecting" class="btn btn-quiet" @click="startSelect"><span class="ms text-[18px]">checklist</span><span class="max-sm:hidden">Select</span></button>
      </div>

      <!-- loading (first load only) -->
      <div v-if="pl.status === 'loading'" class="flex gap-3 overflow-hidden" aria-busy="true" aria-label="Loading places">
        <div v-for="i in 4" :key="i" class="sk"><div class="skp" /><div class="skl" /><div class="skl w-1/2" /></div>
      </div>
      <div v-else-if="pl.status === 'error'" class="state" role="alert">
        <span class="ms">error</span>
        <p class="m-0 font-[650]">Couldn’t load your places</p>
        <p class="m-0 text-text2">{{ pl.error }}</p>
        <button class="btn btn-quiet" @click="pl.load(true)"><span class="ms text-[18px]">refresh</span>Try again</button>
      </div>

      <!-- nothing saved yet -->
      <div v-else-if="empty" class="state">
        <span class="ms">travel_explore</span>
        <p class="m-0 font-[650]">Save the places you want to visit</p>
        <p class="m-0 max-w-[46ch] text-text2">Paste a link from Google Maps above, or search for a place. Then plan a trip and put them on days.</p>
        <button class="btn btn-quiet" @click="ui.open('tripEdit', {})"><span class="ms text-[18px]">luggage</span>Plan a trip</button>
      </div>

      <!-- one list: search, filters, grid or list -->
      <template v-else-if="flat">
        <div class="flex items-center gap-2">
          <h2 class="sec">{{ activeCollection ? activeCollection.name : pl.filter.archived ? 'Archived' : 'Places' }} <span class="n">{{ pl.shown.length }}</span></h2>
          <button v-if="activeCollection" class="icon-btn" :aria-label="`${activeCollection.name} options`" @click="ui.open('placeCollections', { collectionId: activeCollection.id })"><span class="ms text-[19px]">edit</span></button>
          <span class="flex-1" />
          <button v-if="pl.filter.q || pl.filter.category || pl.filter.collection || pl.filter.archived" class="chip" @click="clearFilters"><span class="ms text-[15px]">close</span>Clear</button>
        </div>
        <p v-if="!pl.shown.length" class="m-0 text-text2">No places match.</p>
        <div v-else-if="pl.view === 'list'" class="flex flex-col" role="list">
          <PlaceCard v-for="p in pl.shown" :key="p.id" role="listitem" :p="p" layout="row" :selectable="pl.selecting" :selected="pl.selected.has(p.id)" :sub="p.address ?? ''" @open="open" @menu="placeMenu" @select="onSelect" />
        </div>
        <div v-else class="grid" role="list">
          <PlaceCard v-for="p in pl.shown" :key="p.id" role="listitem" :p="p" layout="tile" :selectable="pl.selecting" :selected="pl.selected.has(p.id)" @open="open" @menu="placeMenu" @select="onSelect" />
        </div>
      </template>

      <!-- sections -->
      <template v-else>
        <section aria-labelledby="pl-up">
          <div class="hd">
            <h2 id="pl-up" class="sec">Upcoming trips <span class="n">{{ pl.upcoming.length || '' }}</span></h2>
            <button class="btn btn-quiet" @click="ui.open('tripEdit', {})"><span class="ms text-[18px]">add</span>New trip</button>
          </div>
          <Carousel v-if="pl.upcoming.length" label="Upcoming trips" :count="pl.upcoming.length">
            <TripCard v-for="t in pl.upcoming" :key="t.id" data-snap :t="t" @open="openTrip" />
          </Carousel>
          <p v-else class="m-0 text-[.9em] text-text2">No trips planned. Start one and add your saved places to it.</p>
        </section>

        <template v-for="s in SECTIONS" :key="s.k">
          <section v-if="s.list.length || s.empty" :aria-labelledby="'pl-' + s.k">
            <div class="hd">
              <h2 :id="'pl-' + s.k" class="sec">{{ s.t }} <span class="n">{{ s.list.length || '' }}</span></h2>
              <button v-if="s.k === 'saved' && s.list.length > 4" class="chip" @click="pl.view = 'grid'">See all</button>
            </div>
            <Carousel v-if="s.list.length" :label="s.t" :count="s.list.length">
              <PlaceCard v-for="p in s.list.slice(0, 40)" :key="p.id" data-snap :p="p" :selectable="pl.selecting" :selected="pl.selected.has(p.id)" @open="open" @menu="placeMenu" @select="onSelect" />
            </Carousel>
            <p v-else class="m-0 text-[.9em] text-text2">{{ s.empty }}</p>
          </section>
          <!-- collections sit after favourites -->
          <section v-if="s.k === 'fav'" aria-labelledby="pl-col">
            <div class="hd">
              <h2 id="pl-col" class="sec">Collections <span class="n">{{ pl.collections.length || '' }}</span></h2>
              <button class="btn btn-quiet" @click="ui.open('placeCollections', {})"><span class="ms text-[18px]">add</span>New</button>
            </div>
            <Carousel v-if="pl.collections.length" label="Collections" :count="pl.collections.length">
              <button v-for="c in pl.collections" :key="c.id" data-snap class="col" type="button" :aria-label="`Show collection ${c.name}`" @click="showCollection(c)">
                <PlacePhoto :src="collectionCover(c).src" alt="" :category="collectionCover(c).cat" ratio="1 / 1" rounded="rounded-r2" />
                <span class="cn"><span class="ms text-[16px]">{{ c.icon ?? 'bookmarks' }}</span>{{ c.name }}</span>
                <span class="cc">{{ c.place_count }} place{{ c.place_count === 1 ? '' : 's' }}</span>
              </button>
            </Carousel>
            <p v-else class="m-0 text-[.9em] text-text2">Group places your way: temples, restaurants, road trips, weekend getaways.</p>
          </section>
        </template>

        <section v-if="pl.pastTrips.length" aria-labelledby="pl-past">
          <div class="hd"><h2 id="pl-past" class="sec">Past trips <span class="n">{{ pl.pastTrips.length }}</span></h2></div>
          <Carousel label="Past trips" :count="pl.pastTrips.length">
            <TripCard v-for="t in pl.pastTrips" :key="t.id" data-snap :t="t" @open="openTrip" />
          </Carousel>
        </section>
      </template>
    </ScrollArea>

    <!-- selection bar -->
    <div v-if="pl.selecting" class="selbar glass-strong" role="toolbar" aria-label="Selected places">
      <span class="px-1 text-[.9em] font-[650]">{{ pl.selected.size }} selected</span>
      <span class="flex-1" />
      <button class="icon-btn" aria-label="Add selected to favourites" data-tip="Favourite" :disabled="!pl.selected.size" @click="pl.bulk('favorite')"><span class="ms text-[20px]">favorite</span></button>
      <button class="icon-btn" aria-label="Add selected to a trip" data-tip="Add to trip" :disabled="!pl.selected.size" @click="ui.open('placeToTrip', { placeIds: selIds })"><span class="ms text-[20px]">luggage</span></button>
      <button class="icon-btn" aria-label="More actions for selected" :disabled="!pl.selected.size" @click="bulkMenu"><span class="ms text-[20px]">more_horiz</span></button>
      <button class="icon-btn text-bad" aria-label="Delete selected" data-tip="Delete" :disabled="!pl.selected.size" @click="ui.open('placesConfirm', { kind: 'places', ids: selIds })"><span class="ms text-[20px]">delete</span></button>
      <button class="btn btn-quiet" @click="stopSelect">Done</button>
    </div>
  </div>
</template>

<style scoped>
.paste {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: var(--r2);
  padding: 8px 8px 8px 14px;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.search {
  display: flex;
  height: 36px;
  min-width: 160px;
  flex: 1 1 200px;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  background: var(--fill);
  padding: 0 12px;
}
.hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.sec {
  margin: 0;
  font-size: 1.02em;
  font-weight: 680;
}
.n {
  margin-left: 4px;
  font-weight: 500;
  color: var(--text3);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(160px, 44%), 1fr));
  gap: 14px 12px;
}
.col {
  display: flex;
  width: clamp(130px, 34vw, 160px);
  flex-direction: column;
  gap: 6px;
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.col :deep(.ph) {
  border-radius: var(--r2);
}
.cn {
  display: flex;
  align-items: center;
  gap: 5px;
  font-weight: 650;
  font-size: 0.92em;
}
.cc {
  margin-top: -4px;
  font-size: 0.78em;
  color: var(--text2);
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 0.84em;
  color: var(--text2);
}
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 16px;
  text-align: center;
}
.state > .ms {
  font-size: 40px;
  color: var(--accent);
}
.sk {
  display: flex;
  width: 200px;
  flex: none;
  flex-direction: column;
  gap: 8px;
}
.skp {
  aspect-ratio: 4 / 3;
  border-radius: var(--r2);
  background: var(--fill);
}
.skl {
  height: 12px;
  border-radius: 6px;
  background: var(--fill);
}
.selbar {
  position: absolute;
  left: 50%;
  bottom: 12px;
  z-index: 6;
  display: flex;
  width: min(560px, calc(100% - 24px));
  transform: translateX(-50%);
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 6px 8px 6px 14px;
}
</style>
