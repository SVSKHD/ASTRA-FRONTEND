/**
 * Aureon's Places & trips API (docs/places-api.md). Every call is the signed-in account's own data;
 * the provider keys (Google, OSM contact) stay in Aureon. If this Aureon has no Places routes yet,
 * `placesServer.missing` turns on and the app says "Needs Aureon update"; nothing is simulated.
 * Creates carry a client_id so a retry never duplicates; long calls take an AbortSignal.
 */
import { reactive } from 'vue'
import { aureon, errorMessage, useMockAdapters } from '@/api/client'
import type {
  AiPrefs, Collection, ManualPlace, Page, Place, PlacePreview, Providers, Route, Stop, StopStatus, SuggestionRun, Trip,
  TripDetail, AiAction,
} from '@/features/places/types'

import type { paths } from '@/api/schema'

type Res = { data?: unknown; error?: unknown; response: Response }
// Typed against Aureon's OpenAPI (src/api/schema.d.ts, `npm run api:gen`). The app's own shapes
// (features/places/types.ts) mirror the schema; requests whose enums the schema keeps as plain
// strings are passed as the route's body type.
type Body<P extends keyof paths, M extends 'post' | 'put' | 'patch'> = paths[P][M] extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never

export const placesServer = reactive({ missing: false })
export const NEEDS_PLACES = 'Places needs an Aureon update that isn’t on this server yet.'

export class PlacesError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
    public detail: Record<string, unknown> | null = null,
    public retryAfter: number | null = null,
  ) {
    super(message)
  }
}

/** fixed wording for the codes the person can act on; anything else shows Aureon's own message */
const FIXED: Record<string, string> = {
  stale_version: 'This changed on another device. The latest version is shown; try again.',
  duplicate_place: 'You’ve already saved this place.',
  invalid_url: 'That isn’t a link Aureon can read. Paste a Google Maps link, or search instead.',
  unsupported_url: 'That Maps link isn’t a single place (directions or a search list). Open the place and share it again.',
  url_not_allowed: 'Only Google Maps links are accepted.',
  resolve_failed: 'Couldn’t read that link. Search for the place instead.',
  provider_not_configured: 'Place details need a provider set up in Aureon (GOOGLE_MAPS_API_KEY). You can still add it by hand.',
  provider_unavailable: 'The place-data provider didn’t answer. Try again later, or add the place by hand.',
  rate_limited: 'Too many requests right now. Wait a moment and try again.',
  places_ai_disabled: 'The Trip Assistant is off on this Aureon server (PLACES_AI_ENABLED).',
  consent_required: 'Allow sending trip details to the AI first (Places settings).',
  action_disabled: 'This assistant action is switched off in Places settings.',
  budget_exceeded: 'The Trip Assistant budget is used up (or not set), so nothing was sent.',
  ai_unavailable: 'The AI provider isn’t available right now.',
  invalid_model_output: 'The AI answered in a form Aureon couldn’t check, so nothing was used.',
  cancelled: 'Stopped.',
}
const routeMissing = (r: Res) =>
  (r.response.status === 404 && (r.error as { detail?: unknown } | undefined)?.detail === 'Not Found') || r.response.status === 405

async function call<T>(p: Promise<unknown>): Promise<T> {
  let r: Res
  try {
    r = (await p) as Res
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new PlacesError('Stopped.', 0, 'aborted')
    throw new PlacesError('You’re offline, or Aureon can’t be reached.', 0, 'network')
  }
  if (routeMissing(r)) {
    placesServer.missing = true
    throw new PlacesError(NEEDS_PLACES, r.response.status, 'needs_update')
  }
  if (r.response.status === 204) return null as T
  if (!r.response.ok || r.error !== undefined) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    const d = (r.error as { detail?: unknown } | undefined)?.detail
    const ra = Number(r.response.headers.get('retry-after'))
    throw new PlacesError((code && FIXED[code]) || message, r.response.status, code ?? null, d && typeof d === 'object' ? (d as Record<string, unknown>) : null, Number.isFinite(ra) && ra > 0 ? ra : null)
  }
  return r.data as T
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = (o: Record<string, unknown>) => ({ params: { query: Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as any } })
const path = <T extends Record<string, string>>(p: T) => ({ params: { path: p } })
const enc = encodeURIComponent

export interface PlaceQuery {
  archived?: boolean
  collection_id?: string
  favorite?: boolean
  visited?: boolean
  q?: string
  sort?: 'recent' | 'name' | 'rating' | 'visited'
  limit?: number
  offset?: number
}
export type PlacePatch = Partial<Pick<Place, 'name' | 'category' | 'notes' | 'favorite' | 'pinned' | 'archived' | 'note_ids'>> & { version: number }
export type TripInput = Partial<Pick<Trip, 'name' | 'description' | 'notes' | 'destinations' | 'start_date' | 'end_date' | 'timezone' | 'start_location' | 'cover_place_id' | 'note_ids' | 'task_ids'>>
export type StopPatch = Partial<Pick<Stop, 'day' | 'time' | 'duration_min' | 'status' | 'note' | 'calendar_doc_id' | 'reminder_doc_id'>> & { version: number }
export interface ScheduleItem {
  id: string
  day: string | null
  position: number
  time?: string | null
  duration_min?: number | null
  status?: StopStatus
}
export type BulkAction = 'archive' | 'unarchive' | 'delete' | 'favorite' | 'unfavorite' | 'pin' | 'unpin' | 'add_to_collection' | 'remove_from_collection'

/** Places are only real when this app talks to Aureon (never in the mock prototype) */
export const placesAvailable = () => !useMockAdapters()

export const placesApi = {
  providers: () => call<Providers>(aureon.GET('/api/v1/places/providers')),
  resolve: (url: string, signal?: AbortSignal) => call<{ preview: PlacePreview; provider: string }>(aureon.POST('/api/v1/places/resolve', { body: { url }, signal })),
  search: (body: { q: string; near?: { lat: number; lng: number } | null; radius_km?: number; limit?: number }, signal?: AbortSignal) =>
    call<{ items: PlacePreview[]; provider: string }>(aureon.POST('/api/v1/places/search', { body: body as Body<'/api/v1/places/search', 'post'>, signal })),
  places: (o: PlaceQuery = {}) => call<Page<Place>>(aureon.GET('/api/v1/places', q({ limit: 500, ...o }))),
  place: (id: string) => call<Place>(aureon.GET('/api/v1/places/{place_id}', path({ place_id: id }))),
  createPlace: (body: { client_id: string; preview?: PlacePreview; manual?: ManualPlace; notes?: string; favorite?: boolean; collection_ids?: string[] }) =>
    call<Place>(aureon.POST('/api/v1/places', { body: body as Body<'/api/v1/places', 'post'> })),
  patchPlace: (id: string, body: PlacePatch) => call<Place>(aureon.PATCH('/api/v1/places/{place_id}', { ...path({ place_id: id }), body: body as Body<'/api/v1/places/{place_id}', 'patch'> })),
  deletePlace: (id: string) => call<null>(aureon.DELETE('/api/v1/places/{place_id}', path({ place_id: id }))),
  refreshPlace: (id: string) => call<Place>(aureon.POST('/api/v1/places/{place_id}/refresh', path({ place_id: id }))),
  addVisit: (id: string, body: { visited_on: string; trip_id?: string | null }) => call<Place>(aureon.POST('/api/v1/places/{place_id}/visits', { ...path({ place_id: id }), body })),
  removeVisit: (id: string, visitedOn: string) =>
    call<Place>(aureon.DELETE('/api/v1/places/{place_id}/visits', { params: { path: { place_id: id }, query: { visited_on: visitedOn } } })),
  bulk: (body: { ids: string[]; action: BulkAction; collection_id?: string }) => call<{ updated: number }>(aureon.POST('/api/v1/places/bulk', { body })),
  /** the photo URL the browser loads: Aureon redirects to a fresh provider URL, the key never leaves Aureon */
  photoUrl: (placeId: string, key: string, w = 800) => `/api/v1/places/${enc(placeId)}/photos/${enc(key)}?w=${w}`,

  collections: () => call<Page<Collection>>(aureon.GET('/api/v1/places/collections', q({ limit: 200 }))),
  createCollection: (body: { client_id: string; name: string; icon?: string | null }) => call<Collection>(aureon.POST('/api/v1/places/collections', { body })),
  patchCollection: (id: string, body: Partial<Pick<Collection, 'name' | 'icon' | 'cover_place_id' | 'position'>> & { version: number }) =>
    call<Collection>(aureon.PATCH('/api/v1/places/collections/{collection_id}', { ...path({ collection_id: id }), body })),
  deleteCollection: (id: string) => call<null>(aureon.DELETE('/api/v1/places/collections/{collection_id}', path({ collection_id: id }))),

  trips: (o: { status?: string; limit?: number; offset?: number } = {}) => call<Page<Trip>>(aureon.GET('/api/v1/trips', q({ limit: 200, ...o }))),
  trip: (id: string) => call<TripDetail>(aureon.GET('/api/v1/trips/{trip_id}', path({ trip_id: id }))),
  createTrip: (body: TripInput & { client_id: string; name: string }) => call<Trip>(aureon.POST('/api/v1/trips', { body: body as Body<'/api/v1/trips', 'post'> })),
  /** Aureon answers the whole TripDetail */
  patchTrip: (id: string, body: TripInput & { version: number; status?: Trip['status'] }) =>
    call<TripDetail>(aureon.PATCH('/api/v1/trips/{trip_id}', { ...path({ trip_id: id }), body: body as Body<'/api/v1/trips/{trip_id}', 'patch'> })),
  deleteTrip: (id: string) => call<null>(aureon.DELETE('/api/v1/trips/{trip_id}', path({ trip_id: id }))),
  duplicateTrip: (id: string, body: { client_id: string; name: string; start_date?: string | null }) =>
    call<TripDetail>(aureon.POST('/api/v1/trips/{trip_id}/duplicate', { ...path({ trip_id: id }), body })),
  addStop: (id: string, body: { client_id: string; place_id?: string; preview?: PlacePreview; day?: string | null; time?: string | null; duration_min?: number | null }) =>
    call<Stop>(aureon.POST('/api/v1/trips/{trip_id}/destinations', { ...path({ trip_id: id }), body: body as Body<'/api/v1/trips/{trip_id}/destinations', 'post'> })),
  patchStop: (id: string, stopId: string, body: StopPatch) =>
    call<Stop>(aureon.PATCH('/api/v1/trips/{trip_id}/destinations/{stop_id}', { ...path({ trip_id: id, stop_id: stopId }), body })),
  deleteStop: (id: string, stopId: string) => call<null>(aureon.DELETE('/api/v1/trips/{trip_id}/destinations/{stop_id}', path({ trip_id: id, stop_id: stopId }))),
  schedule: (id: string, body: { version: number; stops: ScheduleItem[] }) => call<TripDetail>(aureon.PUT('/api/v1/trips/{trip_id}/schedule', { ...path({ trip_id: id }), body })),
  route: (id: string, day?: string | null) => call<Route>(aureon.GET('/api/v1/trips/{trip_id}/route', { params: { path: { trip_id: id }, query: day ? { day } : {} } })),

  aiPrefs: () => call<AiPrefs>(aureon.GET('/api/v1/trips/ai/preferences')),
  setAiPrefs: (body: Partial<Pick<AiPrefs, 'consent' | 'actions' | 'model'>>) => call<AiPrefs>(aureon.PUT('/api/v1/trips/ai/preferences', { body: body as Body<'/api/v1/trips/ai/preferences', 'put'> })),
  suggest: (id: string, body: { client_id: string; action: AiAction; instructions?: string; day?: string | null; radius_km?: number; model?: 'fast' | 'capable' }, signal?: AbortSignal) =>
    call<SuggestionRun>(aureon.POST('/api/v1/trips/{trip_id}/suggest', { ...path({ trip_id: id }), body: body as Body<'/api/v1/trips/{trip_id}/suggest', 'post'>, signal })),
  /** `runRef` is the run id or the client_id the run was started with (so it can be stopped before it answers) */
  cancelSuggest: (id: string, runRef: string) => call<{ cancel_requested: boolean; run: SuggestionRun | null }>(aureon.POST('/api/v1/trips/{trip_id}/suggest/{run_ref}/cancel', path({ trip_id: id, run_ref: runRef }))),
  suggestions: (id: string) => call<Page<SuggestionRun>>(aureon.GET('/api/v1/trips/{trip_id}/suggestions', path({ trip_id: id }))),
  accept: (id: string, runId: string, items: { key: string; day?: string | null; time?: string | null }[]) =>
    call<TripDetail>(aureon.POST('/api/v1/trips/{trip_id}/suggestions/{run_id}/accept', { ...path({ trip_id: id, run_id: runId }), body: { items } })),

  exportAll: () => call<Record<string, unknown>>(aureon.GET('/api/v1/places/export')),
  deleteAll: () => call<{ deleted: Record<string, number> }>(aureon.DELETE('/api/v1/places/data', { body: { confirm: 'delete all my places' } })),
}
