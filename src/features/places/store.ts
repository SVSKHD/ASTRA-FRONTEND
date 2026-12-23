/**
 * Places to Visit & trips (Pinia). All data is Aureon's (services/places.ts); this store keeps what
 * the screens show, applies changes optimistically where it is safe, and reconciles with the server
 * copy on a version conflict. It loads only when Places opens, refreshes when the page becomes
 * visible again (other devices), and never polls or calls AI on its own.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { placesApi, placesAvailable, PlacesError, placesServer, type BulkAction, type PlacePatch, type ScheduleItem, type TripInput } from '@/services/places'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { createTask, newTaskForm } from '@/features/todo/tasks'
import { createReminder } from '@/features/reminders/actions'
import type { LogType } from '@/types'
import { emptyFilter, filterPlaces, groupStops, moveMany, moveStop, scheduleOf, toMin, unscheduledPlaces, upcomingTrips, type PlaceFilter } from './engine'
import type { AiAction, AiPrefs, Collection, ManualPlace, Place, PlacePreview, Providers, Stop, SuggestionRun, Trip, TripDetail } from './types'

const cid = (p: string) => p + '-' + crypto.randomUUID()
const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export type PlacesView = 'carousels' | 'grid' | 'list'

export const usePlaces = defineStore('places', () => {
  const ui = useUi()

  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const error = ref('')
  const offline = ref(typeof navigator !== 'undefined' && !navigator.onLine)
  const providers = ref<Providers | null>(null)
  const places = ref<Place[]>([])
  const collections = ref<Collection[]>([])
  const trips = ref<Trip[]>([])
  const details = reactive<Record<string, TripDetail>>({})
  const aiPrefs = ref<AiPrefs | null>(null)
  const runs = reactive<Record<string, SuggestionRun[]>>({})

  const filter = ref<PlaceFilter>(emptyFilter())
  const view = ref<PlacesView>('carousels')
  const selecting = ref(false)
  const selected = ref<Set<string>>(new Set())
  /** the place whose dialog is open, for "add this place to my trip" */
  const focusPlace = ref<string | null>(null)

  const available = computed(() => placesAvailable())
  const missing = computed(() => placesServer.missing)
  const place = (id: string | null | undefined) => (id ? (places.value.find((p) => p.id === id) ?? null) : null)
  const trip = (id: string | null | undefined) => (id ? (trips.value.find((t) => t.id === id) ?? null) : null)
  const collection = (id: string) => collections.value.find((c) => c.id === id) ?? null

  // dashboard sections, from saved records only
  const live = computed(() => places.value.filter((p) => !p.archived))
  const shown = computed(() => filterPlaces(places.value, filter.value))
  const upcoming = computed(() => upcomingTrips(trips.value, todayIso()))
  const favourites = computed(() => filterPlaces(live.value.filter((p) => p.favorite), { ...filter.value, archived: false }))
  const visited = computed(() => filterPlaces(live.value.filter((p) => p.visited), { ...filter.value, sort: 'visited', archived: false }))
  const unscheduled = computed(() => filterPlaces(unscheduledPlaces(live.value, trips.value), { ...filter.value, archived: false }))
  const pastTrips = computed(() => trips.value.filter((t) => t.status === 'completed' || (t.end_date && t.end_date < todayIso() && t.status !== 'archived')))

  function fail(e: unknown, quiet = false): string {
    const msg = e instanceof PlacesError ? e.message : (e as Error)?.message || 'Something went wrong'
    if (e instanceof PlacesError && e.code === 'network') offline.value = true
    if (!quiet) ui.toast(msg, 'error')
    return msg
  }
  function log(type: LogType, title: string, ref: { k: string; id: string } | null = null, meta = '') {
    useWorkspace().addLog(type, title, ref, meta)
  }

  /* ---------- loading ---------- */
  let loading: Promise<void> | null = null
  async function load(force = false) {
    if (!available.value) return
    if (loading) return loading
    if (status.value === 'ready' && !force) return
    if (status.value !== 'ready') status.value = 'loading'
    loading = (async () => {
      const [pv, ps, cs, ts, ai] = await Promise.allSettled([placesApi.providers(), placesApi.places({ archived: undefined }), placesApi.collections(), placesApi.trips(), placesApi.aiPrefs()])
      if (ps.status === 'rejected' && ts.status === 'rejected') {
        error.value = fail(ps.reason, true)
        status.value = status.value === 'ready' ? 'ready' : 'error'
        return
      }
      if (pv.status === 'fulfilled') providers.value = pv.value
      if (ps.status === 'fulfilled') places.value = ps.value.items
      if (cs.status === 'fulfilled') collections.value = cs.value.items
      if (ts.status === 'fulfilled') trips.value = ts.value.items
      if (ai.status === 'fulfilled') aiPrefs.value = ai.value
      offline.value = false
      error.value = ''
      status.value = 'ready'
    })().finally(() => (loading = null))
    return loading
  }
  // other devices: re-read when the page comes back into view (no polling)
  let watching = false
  function watchVisibility() {
    if (watching || typeof document === 'undefined') return
    watching = true
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && status.value === 'ready') void load(true).then(() => Promise.all(Object.keys(details).map((id) => loadTrip(id, true))))
    })
    window.addEventListener('online', () => {
      offline.value = false
      if (status.value !== 'idle') void load(true)
    })
    window.addEventListener('offline', () => (offline.value = true))
  }
  /** sign-out: nothing of this account stays in memory */
  function reset() {
    status.value = 'idle'
    error.value = ''
    providers.value = null
    places.value = []
    collections.value = []
    trips.value = []
    aiPrefs.value = null
    for (const k of Object.keys(details)) delete details[k]
    for (const k of Object.keys(runs)) delete runs[k]
    filter.value = emptyFilter()
    selected.value = new Set()
    selecting.value = false
    focusPlace.value = null
  }

  /* ---------- places ---------- */
  function upsertPlace(p: Place) {
    const i = places.value.findIndex((x) => x.id === p.id)
    places.value = i < 0 ? [p, ...places.value] : places.value.map((x) => (x.id === p.id ? p : x))
    for (const d of Object.values(details)) if (d.places.some((x) => x.id === p.id)) d.places = d.places.map((x) => (x.id === p.id ? p : x))
  }
  async function resolve(url: string, signal?: AbortSignal) {
    return placesApi.resolve(url.trim(), signal)
  }
  async function search(q: string, near?: { lat: number; lng: number } | null, signal?: AbortSignal) {
    return placesApi.search({ q: q.trim(), near: near ?? null, limit: 10 }, signal)
  }
  async function savePlace(o: { preview?: PlacePreview; manual?: ManualPlace; notes?: string; favorite?: boolean; collection_ids?: string[] }): Promise<Place | null> {
    try {
      const p = await placesApi.createPlace({ client_id: cid('pl'), ...o })
      upsertPlace(p)
      log('place_saved', p.name, { k: 'place', id: p.id })
      ui.toast(`Saved ${p.name}`, 'bookmark_added')
      return p
    } catch (e) {
      if (e instanceof PlacesError && e.code === 'duplicate_place' && typeof e.detail?.place_id === 'string') {
        ui.toast('You’ve already saved this place', 'bookmark')
        const existing = place(e.detail.place_id) ?? (await placesApi.place(e.detail.place_id).catch(() => null))
        if (existing) upsertPlace(existing)
        return existing
      }
      fail(e)
      return null
    }
  }
  /** optimistic edit; on a conflict the server copy wins and the person is told */
  async function patchPlace(id: string, patch: Omit<PlacePatch, 'version'>): Promise<boolean> {
    const cur = place(id)
    if (!cur) return false
    upsertPlace({ ...cur, ...patch } as Place)
    try {
      upsertPlace(await placesApi.patchPlace(id, { ...patch, version: cur.version }))
      return true
    } catch (e) {
      if (e instanceof PlacesError && e.code === 'stale_version' && e.detail?.current) upsertPlace(e.detail.current as Place)
      else upsertPlace(cur)
      fail(e)
      return false
    }
  }
  const toggleFavorite = (p: Place) => patchPlace(p.id, { favorite: !p.favorite })
  const togglePin = (p: Place) => patchPlace(p.id, { pinned: !p.pinned })
  async function setArchived(p: Place, archived: boolean) {
    if (await patchPlace(p.id, { archived })) ui.toast(archived ? `Archived ${p.name}` : `Restored ${p.name}`, archived ? 'archive' : 'unarchive', archived ? () => void setArchived({ ...p, archived: true }, false) : undefined)
  }
  async function deletePlace(p: Place) {
    try {
      await placesApi.deletePlace(p.id)
      places.value = places.value.filter((x) => x.id !== p.id)
      for (const d of Object.values(details)) {
        d.stops = d.stops.filter((s) => s.place_id !== p.id)
        d.places = d.places.filter((x) => x.id !== p.id)
      }
      ui.toast(`Deleted ${p.name}`, 'delete')
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }
  async function refreshPlace(p: Place) {
    try {
      upsertPlace(await placesApi.refreshPlace(p.id))
      ui.toast('Details refreshed', 'refresh')
    } catch (e) {
      fail(e)
    }
  }
  async function markVisited(p: Place, on = todayIso(), tripId: string | null = null) {
    try {
      upsertPlace(await placesApi.addVisit(p.id, { visited_on: on, trip_id: tripId }))
      log('place_visited', p.name, { k: 'place', id: p.id })
    } catch (e) {
      fail(e)
    }
  }
  async function unmarkVisited(p: Place) {
    if (!p.last_visited_on) return
    try {
      upsertPlace(await placesApi.removeVisit(p.id, p.last_visited_on))
    } catch (e) {
      fail(e)
    }
  }
  async function bulk(action: BulkAction, ids = [...selected.value], collectionId?: string) {
    if (!ids.length) return
    try {
      const r = await placesApi.bulk({ ids, action, collection_id: collectionId })
      await load(true)
      ui.toast(`${r.updated} place${r.updated === 1 ? '' : 's'} updated`, 'done_all')
      selected.value = new Set()
      selecting.value = false
    } catch (e) {
      fail(e)
    }
  }
  function toggleSelect(id: string) {
    const s = new Set(selected.value)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    selected.value = s
    selecting.value = s.size > 0 || selecting.value
  }

  /* ---------- collections ---------- */
  async function createCollection(name: string, icon: string | null = null) {
    try {
      const c = await placesApi.createCollection({ client_id: cid('co'), name: name.trim(), icon })
      collections.value = [...collections.value, c]
      return c
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function patchCollection(c: Collection, patch: Partial<Pick<Collection, 'name' | 'icon' | 'cover_place_id' | 'position'>>) {
    try {
      const n = await placesApi.patchCollection(c.id, { ...patch, version: c.version })
      collections.value = collections.value.map((x) => (x.id === c.id ? n : x))
    } catch (e) {
      fail(e)
      if (e instanceof PlacesError && e.code === 'stale_version') await load(true)
    }
  }
  async function deleteCollection(c: Collection) {
    try {
      await placesApi.deleteCollection(c.id)
      collections.value = collections.value.filter((x) => x.id !== c.id)
      places.value = places.value.map((p) => (p.collection_ids.includes(c.id) ? { ...p, collection_ids: p.collection_ids.filter((x) => x !== c.id) } : p))
      if (filter.value.collection === c.id) filter.value = { ...filter.value, collection: '' }
    } catch (e) {
      fail(e)
    }
  }
  async function setInCollection(p: Place, c: Collection, inIt: boolean) {
    await bulk(inIt ? 'add_to_collection' : 'remove_from_collection', [p.id], c.id)
  }

  /* ---------- trips ---------- */
  function upsertTrip(t: Trip) {
    const i = trips.value.findIndex((x) => x.id === t.id)
    trips.value = i < 0 ? [t, ...trips.value] : trips.value.map((x) => (x.id === t.id ? t : x))
    if (details[t.id]) details[t.id] = { ...details[t.id], ...t }
  }
  function setDetail(d: TripDetail) {
    details[d.id] = d
    const { stops: _s, places: ps, conflicts: _c, ...t } = d
    upsertTrip(t as Trip)
    for (const p of ps) if (!places.value.some((x) => x.id === p.id)) places.value = [...places.value, p]
  }
  async function loadTrip(id: string, force = false): Promise<TripDetail | null> {
    if (details[id] && !force) return details[id]
    try {
      const d = await placesApi.trip(id)
      setDetail(d)
      return d
    } catch (e) {
      fail(e, force)
      return null
    }
  }
  async function createTrip(input: TripInput & { name: string }): Promise<Trip | null> {
    try {
      const t = await placesApi.createTrip({ client_id: cid('tr'), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...input })
      upsertTrip(t)
      log('trip_created', t.name, { k: 'trip', id: t.id })
      return t
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function patchTrip(t: Trip, patch: TripInput & { status?: Trip['status'] }): Promise<boolean> {
    try {
      // Aureon answers the whole trip (stops, places, conflicts)
      const n = await placesApi.patchTrip(t.id, { ...patch, version: t.version })
      setDetail(n)
      if (patch.status === 'completed') log('trip_completed', n.name, { k: 'trip', id: n.id })
      else log('trip_updated', n.name, { k: 'trip', id: n.id })
      // the dates moved: the days shown change, and linked events may be outside them now
      return true
    } catch (e) {
      fail(e)
      if (e instanceof PlacesError && e.code === 'stale_version') await loadTrip(t.id, true)
      return false
    }
  }
  async function deleteTrip(t: Trip) {
    try {
      const d = details[t.id]
      await placesApi.deleteTrip(t.id)
      if (d) for (const s of d.stops) unlinkStopDocs(s)
      trips.value = trips.value.filter((x) => x.id !== t.id)
      delete details[t.id]
      places.value = places.value.map((p) => (p.trip_ids.includes(t.id) ? { ...p, trip_ids: p.trip_ids.filter((x) => x !== t.id) } : p))
      ui.toast(`Deleted ${t.name}`, 'delete')
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }
  async function duplicateTrip(t: Trip, name: string, startDate: string | null) {
    try {
      const n = await placesApi.duplicateTrip(t.id, { client_id: cid('tr'), name, start_date: startDate })
      setDetail(n)
      log('trip_created', n.name, { k: 'trip', id: n.id }, 'Copy of ' + t.name)
      return n
    } catch (e) {
      fail(e)
      return null
    }
  }

  /* ---------- stops ---------- */
  async function addStops(tripId: string, items: { place_id?: string; preview?: PlacePreview; day?: string | null; time?: string | null }[]) {
    const out: Stop[] = []
    for (const it of items) {
      try {
        out.push(await placesApi.addStop(tripId, { client_id: cid('st'), ...it }))
      } catch (e) {
        fail(e)
      }
    }
    if (out.length) {
      await loadTrip(tripId, true)
      await load(true)
      const t = trip(tripId)
      log('trip_place_added', `${out.length} place${out.length === 1 ? '' : 's'} added to ${t?.name ?? 'a trip'}`, { k: 'trip', id: tripId })
    }
    return out
  }
  async function patchStop(tripId: string, s: Stop, patch: Partial<Pick<Stop, 'day' | 'time' | 'duration_min' | 'status' | 'note'>>) {
    const d = details[tripId]
    if (d) d.stops = d.stops.map((x) => (x.id === s.id ? { ...x, ...patch } : x))
    try {
      const n = await placesApi.patchStop(tripId, s.id, { ...patch, version: s.version })
      if (details[tripId]) details[tripId].stops = details[tripId].stops.map((x) => (x.id === n.id ? n : x))
      if ('day' in patch || 'time' in patch || 'duration_min' in patch) await syncStopDocs(tripId, n)
      if (patch.status === 'visited') {
        const p = place(n.place_id)
        if (p) await markVisited(p, n.day ?? todayIso(), tripId)
      }
      await loadTrip(tripId, true)
      return n
    } catch (e) {
      fail(e)
      await loadTrip(tripId, true)
      return null
    }
  }
  async function removeStop(tripId: string, s: Stop) {
    try {
      await placesApi.deleteStop(tripId, s.id)
      unlinkStopDocs(s)
      await loadTrip(tripId, true)
      void load(true)
    } catch (e) {
      fail(e)
    }
  }
  /** save a new order: applied at once, Aureon's answer replaces it; a conflict reloads the trip */
  async function saveSchedule(tripId: string, next: Stop[]) {
    const d = details[tripId]
    if (!d) return
    const before = d.stops
    const moved = next.filter((n) => {
      const b = before.find((x) => x.id === n.id)
      return b && (b.day !== n.day || b.time !== n.time)
    })
    d.stops = next
    const items: ScheduleItem[] = scheduleOf(groupStops(next, d)).map((i) => ({ ...i, time: next.find((s) => s.id === i.id)?.time ?? null }))
    try {
      const n = await placesApi.schedule(tripId, { version: d.version, stops: items })
      setDetail(n)
      for (const m of moved) {
        const s = n.stops.find((x) => x.id === m.id)
        if (s) await syncStopDocs(tripId, s)
      }
      if (moved.length) log('trip_updated', `Itinerary changed: ${n.name}`, { k: 'trip', id: tripId })
    } catch (e) {
      d.stops = before
      fail(e)
      if (e instanceof PlacesError && e.code === 'stale_version') await loadTrip(tripId, true)
    }
  }
  const moveTo = (tripId: string, id: string, day: string | null, index: number) => {
    const d = details[tripId]
    if (d) return saveSchedule(tripId, moveStop(d.stops, d, id, day, index))
  }
  const moveManyTo = (tripId: string, ids: string[], day: string | null) => {
    const d = details[tripId]
    if (d) return saveSchedule(tripId, moveMany(d.stops, d, ids, day))
  }

  /* ---------- Calendar, Todo, Reminders, Notes (workspace records, linked by id) ---------- */
  const endOf = (time: string, dur: number | null) => {
    const m = Math.min(23 * 60 + 59, toMin(time) + (dur ?? 60))
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  }
  /** publish scheduled stops to the Calendar; one event per stop, updated in place afterwards */
  async function publishToCalendar(tripId: string, stopIds: string[], remind: boolean) {
    const d = details[tripId]
    if (!d) return 0
    const ws = useWorkspace()
    let n = 0
    for (const s of d.stops.filter((x) => stopIds.includes(x.id) && x.day)) {
      const p = place(s.place_id)
      const patch: { calendar_doc_id?: string; reminder_doc_id?: string } = {}
      if (!s.calendar_doc_id || !ws.events.some((e) => e.id === s.calendar_doc_id)) {
        const id = 'e' + crypto.randomUUID().slice(0, 8)
        ws.events = [...ws.events, { id, title: `${p?.name ?? 'Visit'} · ${d.name}`, date: s.day!, start: s.time, end: s.time ? endOf(s.time, s.duration_min) : null, allDay: !s.time, h: 28, src: 'local', trip: tripId, stop: s.id }]
        patch.calendar_doc_id = id
      }
      if (remind && s.time && (!s.reminder_doc_id || !ws.reminders.some((r) => r.id === s.reminder_doc_id))) {
        const r = createReminder({ title: `${p?.name ?? 'Visit'} (${d.name})`, desc: p?.address ?? '', time: s.time, date: s.day!, priority: 'medium', notify: ['push'], link: null, rec: { freq: 'none', interval: 1, days: [], monthDay: null, unit: 'day', end: { type: 'never', date: '', count: 10 } } })
        patch.reminder_doc_id = r.id
      }
      if (Object.keys(patch).length) {
        try {
          const ns = await placesApi.patchStop(tripId, s.id, { ...patch, version: s.version })
          d.stops = d.stops.map((x) => (x.id === ns.id ? ns : x))
          n++
        } catch (e) {
          fail(e)
        }
      }
    }
    if (n) ui.toast(`${n} visit${n === 1 ? '' : 's'} added to Calendar`, 'event')
    return n
  }
  /** a rescheduled stop moves its linked event and reminder; it never makes a second one */
  async function syncStopDocs(tripId: string, s: Stop) {
    const ws = useWorkspace()
    if (s.calendar_doc_id && ws.events.some((e) => e.id === s.calendar_doc_id)) {
      if (!s.day) ws.events = ws.events.filter((e) => e.id !== s.calendar_doc_id)
      else ws.updEvent(s.calendar_doc_id, { date: s.day, start: s.time, end: s.time ? endOf(s.time, s.duration_min) : null, allDay: !s.time })
    }
    if (s.reminder_doc_id && ws.reminders.some((r) => r.id === s.reminder_doc_id)) {
      if (!s.day || !s.time) ws.reminders = ws.reminders.filter((r) => r.id !== s.reminder_doc_id)
      else ws.updRem(s.reminder_doc_id, { date: s.day, time: s.time })
    }
    // an unscheduled stop has no event any more: drop the stale links
    if (!s.day && (s.calendar_doc_id || s.reminder_doc_id)) {
      try {
        const n = await placesApi.patchStop(tripId, s.id, { calendar_doc_id: null, reminder_doc_id: !s.time ? null : s.reminder_doc_id, version: s.version })
        if (details[tripId]) details[tripId].stops = details[tripId].stops.map((x) => (x.id === n.id ? n : x))
      } catch {
        /* the next load shows the server copy */
      }
    }
  }
  function unlinkStopDocs(s: Stop) {
    const ws = useWorkspace()
    if (s.calendar_doc_id) ws.events = ws.events.filter((e) => e.id !== s.calendar_doc_id)
    if (s.reminder_doc_id) ws.reminders = ws.reminders.filter((r) => r.id !== s.reminder_doc_id)
  }
  /** a preparation task with a checklist (packing, bookings), linked to the trip */
  async function addPrepTask(t: Trip, title: string, items: string[], date: string | null) {
    const f = newTaskForm({ title, date: date ?? undefined, tags: ['travel'] })
    f.desc = `For ${t.name}`
    f.checklist = items.filter(Boolean).map((x, i) => ({ id: 'c' + i + crypto.randomUUID().slice(0, 4), t: x, d: false }))
    const id = createTask(f)
    if (id) await patchTrip(trip(t.id) ?? t, { task_ids: [...t.task_ids, id] })
    return id
  }
  async function linkNote(kind: 'trip' | 'place', id: string, noteId: string, on: boolean) {
    if (kind === 'trip') {
      const t = trip(id)
      if (t) await patchTrip(t, { note_ids: on ? [...new Set([...t.note_ids, noteId])] : t.note_ids.filter((x) => x !== noteId) })
    } else {
      const p = place(id)
      if (p) await patchPlace(id, { note_ids: on ? [...new Set([...p.note_ids, noteId])] : p.note_ids.filter((x) => x !== noteId) })
    }
  }

  /* ---------- Trip Assistant (AI; only when the person asks) ---------- */
  const running = reactive<Record<string, { run: SuggestionRun | null; action: AiAction; ctrl: AbortController; started: number; clientId: string }>>({})
  async function setAi(patch: Partial<Pick<AiPrefs, 'consent' | 'actions' | 'model'>>) {
    try {
      aiPrefs.value = await placesApi.setAiPrefs(patch)
    } catch (e) {
      fail(e)
    }
  }
  async function loadRuns(tripId: string) {
    try {
      runs[tripId] = (await placesApi.suggestions(tripId)).items
    } catch (e) {
      fail(e, true)
    }
  }
  async function suggest(tripId: string, action: AiAction, o: { instructions?: string; day?: string | null; radius_km?: number; model?: 'fast' | 'capable' } = {}): Promise<SuggestionRun | null> {
    if (running[tripId]) return null
    const ctrl = new AbortController()
    const clientId = cid('sr')
    running[tripId] = { run: null, action, ctrl, started: Date.now(), clientId }
    try {
      // a cancelled run still answers (status "cancelled"); it is shown like any other
      const r = await placesApi.suggest(tripId, { client_id: clientId, action, ...o }, ctrl.signal)
      runs[tripId] = [r, ...(runs[tripId] ?? []).filter((x) => x.id !== r.id)]
      return r
    } catch (e) {
      if (!(e instanceof PlacesError && e.code === 'aborted')) fail(e)
      void loadRuns(tripId)
      return null
    } finally {
      delete running[tripId]
    }
  }
  /** stop: Aureon is told first (by the run's client id, so it works before the run answers), then
   * the request here is let go. Aureon stops between steps; a model call already sent finishes. */
  async function cancelSuggest(tripId: string) {
    const r = running[tripId]
    if (!r) return
    await placesApi.cancelSuggest(tripId, r.clientId).catch(() => null)
    r.ctrl.abort()
    await loadRuns(tripId)
    ui.toast('Trip Assistant stopped', 'stop_circle')
  }
  async function acceptSuggestions(tripId: string, run: SuggestionRun, items: { key: string; day: string | null; time: string | null }[]) {
    if (!items.length) return false
    try {
      const d = await placesApi.accept(tripId, run.id, items)
      setDetail(d)
      await load(true)
      await loadRuns(tripId)
      log('trip_place_added', `${items.length} suggested place${items.length === 1 ? '' : 's'} added to ${d.name}`, { k: 'trip', id: tripId }, 'Trip Assistant')
      ui.toast(`Added ${items.length} place${items.length === 1 ? '' : 's'}`, 'add_location_alt')
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }

  /* ---------- privacy ---------- */
  async function exportAll() {
    try {
      const data = await placesApi.exportAll()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `astra-places-${todayIso()}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      ui.toast('Your places and trips were downloaded', 'download')
    } catch (e) {
      fail(e)
    }
  }
  async function deleteAll() {
    try {
      for (const d of Object.values(details)) for (const s of d.stops) unlinkStopDocs(s)
      await placesApi.deleteAll()
      reset()
      await load(true)
      ui.toast('All places and trips deleted', 'delete_forever')
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }

  const lastPhoto = shallowRef<Record<string, string>>({})
  /** the image URL for a saved place's photo (Aureon redirects to the provider) */
  const photoUrl = (p: Pick<Place, 'id' | 'photos'>, i = 0, w = 800) => (p.photos[i] ? placesApi.photoUrl(p.id, p.photos[i].key, w) : null)

  return {
    status, error, offline, providers, places, collections, trips, details, aiPrefs, runs, running, filter, view, selecting, selected, focusPlace,
    available, missing, place, trip, collection, shown, upcoming, favourites, visited, unscheduled, pastTrips, lastPhoto,
    load, watchVisibility, reset, resolve, search, savePlace, patchPlace, toggleFavorite, togglePin, setArchived, deletePlace, refreshPlace,
    markVisited, unmarkVisited, bulk, toggleSelect, createCollection, patchCollection, deleteCollection, setInCollection,
    loadTrip, createTrip, patchTrip, deleteTrip, duplicateTrip, addStops, patchStop, removeStop, saveSchedule, moveTo, moveManyTo,
    publishToCalendar, addPrepTask, linkNote, setAi, loadRuns, suggest, cancelSuggest, acceptSuggestions, exportAll, deleteAll, photoUrl,
    today: todayIso,
  }
})
