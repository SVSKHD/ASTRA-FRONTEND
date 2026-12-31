<script setup lang="ts">
/**
 * The trip planner. Plan: one row of stop cards per day (and Unscheduled), drag between days by
 * the handle, edit time / duration / status inline, select several to schedule at once, estimated
 * distances between stops, and an order optimiser that is pure arithmetic (no AI). Assistant: the
 * optional AI. Details: notes, linked notes, preparation tasks, Calendar and reminders, duplicate,
 * complete, delete. Never invents a date or a time.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import Carousel from '@/components/ui/Carousel.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { fmtDate } from '@/lib/date'
import { placesApi } from '@/services/places'
import PlacePhoto from '../PlacePhoto.vue'
import StopCard from '../StopCard.vue'
import TripAssistant from '../TripAssistant.vue'
import TripDetails from '../TripDetails.vue'
import { STOP_STATUS } from '../labels'
import { directionsLink, fmtKm, fmtMin, groupStops, hasCoords, isTime, tripDays, tripRange } from '../engine'
import { useStopDrag } from '../useStopDrag'
import type { Route, Stop, StopStatus } from '../types'
import { usePlaces } from '../store'

const props = defineProps<{ id: string }>()
const ui = useUi()
const pl = usePlaces()
const tab = ref<'plan' | 'assistant' | 'details'>('plan')
const loading = ref(true)
onMounted(async () => {
  await pl.load()
  await pl.loadTrip(props.id, true)
  loading.value = false
})
const d = computed(() => pl.details[props.id] ?? null)
const t = computed(() => pl.trip(props.id))
const groups = computed(() => (d.value ? groupStops(d.value.stops, d.value) : { days: [], unscheduled: [] }))
const placeOf = (s: Stop) => d.value?.places.find((p) => p.id === s.place_id) ?? pl.place(s.place_id)
const conflictIds = computed(() => new Set(d.value?.conflicts.flatMap((c) => c.stop_ids) ?? []))
const cover = computed(() => {
  const id = d.value?.cover_place_id ?? d.value?.stops.find((s) => placeOf(s)?.photos.length)?.place_id
  const p = pl.place(id) ?? d.value?.places.find((x) => x.id === id) ?? null
  return p ? { src: pl.photoUrl(p, 0, 1200), cat: p.category } : { src: null, cat: 'other' }
})
const dayLabel = (day: string, i: number) => `Day ${i + 1} · ${fmtDate(day)}`

/* drag and drop */
const { dragging, over, grab, UNSCHEDULED } = useStopDrag((id, target) => void pl.moveTo(props.id, id, target.day, target.index))
function keyMove(s: Stop, e: KeyboardEvent) {
  if (!e.altKey || !d.value) return
  const days = [...groups.value.days.map((g) => g.day), null] as (string | null)[]
  const list = s.day ? (groups.value.days.find((g) => g.day === s.day)?.stops ?? []) : groups.value.unscheduled
  const i = list.findIndex((x) => x.id === s.id)
  const di = days.indexOf(s.day)
  if (e.key === 'ArrowLeft' && i > 0) void pl.moveTo(props.id, s.id, s.day, i - 1)
  else if (e.key === 'ArrowRight' && i < list.length - 1) void pl.moveTo(props.id, s.id, s.day, i + 1)
  else if (e.key === 'ArrowUp' && di > 0) void pl.moveTo(props.id, s.id, days[di - 1], 999)
  else if (e.key === 'ArrowDown' && di < days.length - 1) void pl.moveTo(props.id, s.id, days[di + 1], 999)
  else return
  e.preventDefault()
}

/* inline stop editor */
const edit = reactive<{ id: string | null; day: string; time: string; dur: string; status: StopStatus; note: string; err: string }>({ id: null, day: '', time: '', dur: '', status: 'planned', note: '', err: '' })
const editing = computed(() => d.value?.stops.find((s) => s.id === edit.id) ?? null)
function openEdit(s: Stop) {
  Object.assign(edit, { id: s.id, day: s.day ?? '', time: s.time ?? '', dur: s.duration_min ? String(s.duration_min) : '', status: s.status, note: s.note, err: '' })
}
const dayOptions = computed(() => [{ value: '', label: 'Unscheduled' }, ...(d.value ? tripDays(d.value).map((x) => ({ value: x, label: fmtDate(x) })) : [])])
async function saveEdit() {
  const s = editing.value
  if (!s) return
  if (edit.time && !isTime(edit.time)) return void (edit.err = 'That time isn’t valid')
  if (edit.time && !edit.day) return void (edit.err = 'Pick a day for that time')
  const dur = edit.dur.trim() ? Number(edit.dur) : null
  if (dur != null && (!Number.isInteger(dur) || dur < 5 || dur > 1440)) return void (edit.err = 'Duration is minutes, 5 to 1440')
  const patch: Partial<Pick<Stop, 'day' | 'time' | 'duration_min' | 'status' | 'note'>> = {}
  if ((s.day ?? '') !== edit.day) patch.day = edit.day || null
  if ((s.time ?? '') !== edit.time) patch.time = edit.time || null
  if (s.duration_min !== dur) patch.duration_min = dur
  if (s.status !== edit.status) patch.status = edit.status
  if (s.note !== edit.note) patch.note = edit.note
  edit.id = null
  if (Object.keys(patch).length) await pl.patchStop(props.id, s, patch)
}
function stopMenu(e: MouseEvent, s: Stop) {
  const p = placeOf(s)
  ui.openMenu(e, [
    { icon: 'edit_calendar', label: 'Day, time and duration…', run: () => openEdit(s) },
    { head: 'Move to' },
    ...dayOptions.value.filter((o) => o.value !== (s.day ?? '')).map((o) => ({ icon: o.value ? 'today' : 'event_busy', label: o.label, run: () => void pl.moveTo(props.id, s.id, o.value || null, 999) })),
    { sep: true },
    ...(['visited', 'skipped', 'planned'] as StopStatus[]).filter((x) => x !== s.status).map((x) => ({ icon: STOP_STATUS[x].i, label: x === 'planned' ? 'Back to planned' : `Mark ${STOP_STATUS[x].l.toLowerCase()}`, run: () => void pl.patchStop(props.id, s, { status: x }) })),
    { sep: true },
    ...(p ? [{ icon: 'open_in_full', label: 'Open place', run: () => ui.open('place', { id: p.id }) }, { icon: 'directions', label: 'Directions', run: () => window.open(directionsLink(p), '_blank', 'noopener') }] : []),
    { icon: 'remove_circle', label: 'Remove from trip', danger: true, run: () => void pl.removeStop(props.id, s) },
  ])
}

/* selection and bulk scheduling */
const selecting = ref(false)
const sel = ref<Set<string>>(new Set())
function toggleSel(id: string) {
  const s = new Set(sel.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  sel.value = s
}
function bulkMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { head: 'Schedule on' },
    ...dayOptions.value.map((o) => ({ icon: o.value ? 'today' : 'event_busy', label: o.label, run: () => void Promise.resolve(pl.moveManyTo(props.id, [...sel.value], o.value || null)).then(endSel) })),
    { sep: true },
    { icon: 'where_to_vote', label: 'Mark visited', run: () => void bulkStatus('visited') },
    { icon: 'block', label: 'Mark skipped', run: () => void bulkStatus('skipped') },
  ])
}
async function bulkStatus(st: StopStatus) {
  for (const s of d.value?.stops.filter((x) => sel.value.has(x.id)) ?? []) await pl.patchStop(props.id, s, { status: st })
  endSel()
}
function endSel() {
  selecting.value = false
  sel.value = new Set()
}

/* route estimates (straight line × 1.3 unless Aureon has Google routes on) and the optimiser */
const routes = reactive<Record<string, Route | null>>({})
async function loadRoute(day: string) {
  try {
    routes[day] = await placesApi.route(props.id, day)
  } catch {
    routes[day] = null
  }
}
watch(
  () => d.value?.stops.map((s) => `${s.id}${s.day}${s.position}`).join(),
  () => {
    for (const g of groups.value.days) if (g.stops.filter((s) => hasCoords(placeOf(s))).length > 1) void loadRoute(g.day)
  },
)
const legBefore = (day: string, s: Stop) => {
  const l = routes[day]?.legs.find((x) => x.to_stop === s.id)
  return l ? `≈ ${fmtKm(l.distance_km)} · ${fmtMin(l.travel_min)} from previous${l.method === 'google_routes' ? '' : ' (estimate)'}` : ''
}
const dayTotal = (day: string) => {
  const legs = routes[day]?.legs ?? []
  if (!legs.length) return ''
  return `≈ ${fmtKm(legs.reduce((a, l) => a + l.distance_km, 0))} of travel (estimate)`
}
async function optimise(day: string) {
  await loadRoute(day)
  const order = routes[day]?.order_suggestion ?? []
  const g = groups.value.days.find((x) => x.day === day)
  if (!d.value || !g || order.length < 2 || order.join() === g.stops.map((s) => s.id).join()) return ui.toast('This day is already in the shortest order', 'route')
  const pos = new Map(order.map((id, i) => [id, i]))
  // timed stops keep their times; only the order changes
  await pl.saveSchedule(props.id, d.value.stops.map((s) => (s.day === day && pos.has(s.id) ? { ...s, position: pos.get(s.id)! } : s)))
  ui.toast('Reordered for the shortest route (estimate)', 'route')
}
function routeLink(day: string): string | null {
  const ps = (groups.value.days.find((g) => g.day === day)?.stops ?? []).map(placeOf).filter((p) => hasCoords(p))
  if (ps.length < 2) return null
  const u = new URL('https://www.google.com/maps/dir/')
  u.searchParams.set('api', '1')
  u.searchParams.set('origin', `${ps[0]!.lat},${ps[0]!.lng}`)
  u.searchParams.set('destination', `${ps.at(-1)!.lat},${ps.at(-1)!.lng}`)
  if (ps.length > 2) u.searchParams.set('waypoints', ps.slice(1, -1).slice(0, 8).map((p) => `${p!.lat},${p!.lng}`).join('|'))
  return u.toString()
}
function dayMenu(e: MouseEvent, day: string) {
  const link = routeLink(day)
  ui.openMenu(e, [
    { icon: 'add_location_alt', label: 'Add places to this day', run: () => ui.open('tripAddPlaces', { tripId: props.id, day }) },
    { icon: 'route', label: 'Optimise order (shortest, no AI)', run: () => void optimise(day) },
    ...(link ? [{ icon: 'map', label: 'Route in Google Maps', run: () => window.open(link, '_blank', 'noopener') }] : []),
    { icon: 'event', label: 'Add this day to Calendar', run: () => void pl.publishToCalendar(props.id, groups.value.days.find((g) => g.day === day)?.stops.map((s) => s.id) ?? [], true) },
  ])
}
function more(e: MouseEvent) {
  const x = t.value
  if (!x) return
  ui.openMenu(e, [
    { icon: 'edit', label: 'Edit trip', run: () => ui.open('tripEdit', { id: x.id }) },
    { icon: x.status === 'completed' ? 'replay' : 'flag', label: x.status === 'completed' ? 'Reopen trip' : 'Mark trip completed', run: () => void pl.patchTrip(x, { status: x.status === 'completed' ? 'planned' : 'completed' }) },
    { icon: x.status === 'archived' ? 'unarchive' : 'archive', label: x.status === 'archived' ? 'Restore' : 'Archive', run: () => void pl.patchTrip(x, { status: x.status === 'archived' ? 'planned' : 'archived' }) },
    { sep: true },
    { icon: 'delete', label: 'Delete trip', danger: true, run: () => ui.open('placesConfirm', { kind: 'trip', id: x.id }) },
  ])
}
const TABS_ALL = [
  { k: 'plan' as const, l: 'Plan', i: 'calendar_view_week' },
  { k: 'assistant' as const, l: 'Assistant', i: 'auto_awesome' },
  { k: 'details' as const, l: 'Details', i: 'notes' },
]
const TABS = computed(() => (ui.width < 440 ? TABS_ALL.map(({ i: _i, ...o }) => o) : TABS_ALL))
</script>

<template>
  <GlassDialog v-swipe-tabs="'Trip'" name="trip" :label="t?.name ?? 'Trip'" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="cover">
        <PlacePhoto :src="cover.src" alt="" :category="cover.cat" ratio="auto" />
        <div class="cov">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-[1.25em] font-[700]">{{ t?.name ?? 'Trip' }}</span>
            <span v-if="t" class="text-[.84em] opacity-90">{{ tripRange(t, fmtDate) }}<template v-if="t.destinations.length"> · {{ t.destinations.join(', ') }}</template><template v-if="t.status === 'completed'"> · Completed</template></span>
          </div>
          <button class="ib" aria-label="Trip options" @click="more"><span class="ms text-[20px]">more_horiz</span></button>
          <button class="ib" aria-label="Close" @click="close"><span class="ms text-[20px]">close</span></button>
        </div>
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-2 border-b border-sep px-3 py-2">
        <SegmentedControl v-model="tab" :options="TABS" label="Trip" small />
        <span class="flex-1" />
        <template v-if="tab === 'plan' && d">
          <button v-if="!selecting" class="btn btn-quiet" @click="selecting = true"><span class="ms text-[18px]">checklist</span><span class="max-sm:hidden">Select</span></button>
          <template v-else>
            <button class="btn btn-quiet" :disabled="!sel.size" @click="bulkMenu"><span class="ms text-[18px]">event</span>Schedule {{ sel.size || '' }}</button>
            <button class="btn btn-quiet" @click="endSel">Done</button>
          </template>
          <button class="btn btn-primary" @click="ui.open('tripAddPlaces', { tripId: id })"><span class="ms text-[18px]">add</span><span class="max-sm:hidden">Add places</span></button>
        </template>
      </div>
    </template>

    <div v-if="loading && !d" class="p-6 text-text2" role="status">Loading the trip…</div>
    <div v-else-if="!d" class="p-6 text-text2">This trip couldn’t be loaded.</div>

    <ScrollArea v-else-if="tab === 'plan'" content-class="flex flex-col gap-5 px-4 pb-8 pt-3">
      <div v-if="d.conflicts.length" class="cfl" role="status">
        <span class="ms text-[19px] text-warn">warning</span>
        <ul class="m-0 flex min-w-0 list-none flex-col gap-0.5 p-0 text-[.86em]">
          <li v-for="(c, i) in d.conflicts" :key="i">{{ c.day ? fmtDate(c.day) + ': ' : '' }}{{ c.message }}</li>
        </ul>
      </div>
      <p v-if="!d.stops.length" class="m-0 text-text2">No places in this trip yet. Add saved places, or paste a Maps link.</p>
      <p v-if="!d.start_date" class="m-0 text-[.86em] text-text2">Flexible dates: everything is under Unscheduled until you set dates on the trip.</p>

      <section v-for="(g, i) in groups.days" :key="g.day" class="day" :class="{ over: dragging && over?.day === g.day }" :data-drop-day="g.day" :aria-label="dayLabel(g.day, i)">
        <div class="dh">
          <span class="min-w-0 flex-1">
            <span class="font-[680]">{{ dayLabel(g.day, i) }}</span>
            <span v-if="g.outside" class="ml-2 text-[.8em] text-warn">outside the trip’s dates</span>
            <span class="block text-[.76em] text-text3">{{ g.stops.length ? `${g.stops.length} place${g.stops.length === 1 ? '' : 's'}` : 'Nothing planned' }}{{ dayTotal(g.day) ? ' · ' + dayTotal(g.day) : '' }}</span>
          </span>
          <button class="icon-btn" :aria-label="`${dayLabel(g.day, i)} options`" @click="dayMenu($event, g.day)"><span class="ms text-[20px]">more_horiz</span></button>
        </div>
        <Carousel v-if="g.stops.length" :label="dayLabel(g.day, i)" :count="g.stops.length">
          <StopCard v-for="s in g.stops" :key="s.id" data-snap :s="s" :p="placeOf(s)" :selectable="selecting" :selected="sel.has(s.id)" :dragging="dragging === s.id" :conflict="conflictIds.has(s.id)" :leg="legBefore(g.day, s)" @open="openEdit(s)" @menu="stopMenu($event, s)" @select="toggleSel(s.id)" @grab="grab(s.id, $event)" @key="keyMove(s, $event)" />
        </Carousel>
        <button v-else class="drop" @click="ui.open('tripAddPlaces', { tripId: id, day: g.day })"><span class="ms text-[18px]">add</span>Add places, or drag one here</button>
      </section>

      <section class="day" :class="{ over: dragging && over?.day === null }" :data-drop-day="UNSCHEDULED" aria-label="Unscheduled">
        <div class="dh">
          <span class="min-w-0 flex-1"><span class="font-[680]">Unscheduled</span><span class="block text-[.76em] text-text3">Places without a day: they stay here until you choose one</span></span>
        </div>
        <Carousel v-if="groups.unscheduled.length" label="Unscheduled" :count="groups.unscheduled.length">
          <StopCard v-for="s in groups.unscheduled" :key="s.id" data-snap :s="s" :p="placeOf(s)" :selectable="selecting" :selected="sel.has(s.id)" :dragging="dragging === s.id" :conflict="conflictIds.has(s.id)" @open="openEdit(s)" @menu="stopMenu($event, s)" @select="toggleSel(s.id)" @grab="grab(s.id, $event)" @key="keyMove(s, $event)" />
        </Carousel>
        <p v-else class="drop">Nothing unscheduled</p>
      </section>
    </ScrollArea>

    <TripAssistant v-else-if="tab === 'assistant'" :trip-id="id" />
    <TripDetails v-else :trip-id="id" />

    <!-- inline editor for one stop -->
    <template v-if="editing" #footer>
      <form class="ed" :aria-label="`Edit ${placeOf(editing)?.name ?? 'stop'}`" @submit.prevent="saveEdit">
        <span class="w-full text-[.92em] font-[650]">{{ placeOf(editing)?.name }}</span>
        <div class="flex min-w-[140px] flex-1 flex-col gap-1"><span class="label">Day</span><MenuSelect v-model="edit.day" label="Day" :options="dayOptions" /></div>
        <label class="flex w-[120px] flex-col gap-1"><span class="label">Time</span><input v-model="edit.time" type="time" class="field" :disabled="!edit.day" /></label>
        <label class="flex w-[110px] flex-col gap-1"><span class="label">Minutes</span><input v-model="edit.dur" class="field" inputmode="numeric" placeholder="—" /></label>
        <div class="flex flex-col gap-1"><span class="label">Status</span><SegmentedControl v-model="edit.status" :options="[{ k: 'planned', l: 'Planned' }, { k: 'visited', l: 'Visited' }, { k: 'skipped', l: 'Skipped' }]" label="Status" small /></div>
        <label class="flex w-full flex-col gap-1"><span class="label">Note</span><input v-model="edit.note" class="field" autocomplete="off" /></label>
        <p v-if="edit.err" role="alert" class="m-0 w-full text-[.86em] text-bad">{{ edit.err }}</p>
        <span class="flex w-full justify-end gap-2">
          <button type="button" class="btn btn-quiet" @click="edit.id = null">Cancel</button>
          <button type="submit" class="btn btn-primary">Save</button>
        </span>
      </form>
    </template>
  </GlassDialog>
</template>

<style scoped>
.cover {
  position: relative;
  height: 132px;
  flex: none;
}
.cover :deep(.ph) {
  position: absolute;
  inset: 0;
  height: 100%;
}
.cov {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding: 12px 12px 12px 18px;
  color: #fff;
  background: linear-gradient(rgba(0, 0, 0, 0.1), rgba(0, 0, 0, 0.6));
}
.ib {
  display: grid;
  height: 34px;
  width: 34px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.38);
  color: #fff;
  cursor: pointer;
}
.day {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: var(--r2);
  transition: background 0.15s;
}
.day.over {
  background: var(--accent-soft);
  outline: 2px dashed var(--accent);
  outline-offset: 4px;
}
.dh {
  display: flex;
  align-items: center;
  gap: 8px;
}
.drop {
  display: flex;
  min-height: 64px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0;
  border: 1.5px dashed var(--sep);
  border-radius: var(--r2);
  background: transparent;
  font-size: 0.86em;
  color: var(--text2);
  cursor: pointer;
}
p.drop {
  cursor: default;
}
.cfl {
  display: flex;
  gap: 10px;
  border-radius: var(--r2);
  background: color-mix(in oklch, var(--warn) 12%, transparent);
  padding: 10px 12px;
}
.ed {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
}
@media (prefers-reduced-motion: reduce) {
  .day {
    transition: none;
  }
}
</style>
