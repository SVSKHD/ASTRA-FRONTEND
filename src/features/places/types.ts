/**
 * Places to Visit & trips: the wire shapes of docs/places-api.md, exactly (snake_case).
 * Every value comes from Aureon; nothing here is ever filled with sample data.
 */

export const PLACE_CATEGORIES = [
  'attraction', 'temple', 'religious', 'historic', 'museum', 'restaurant', 'cafe', 'park', 'nature', 'beach',
  'viewpoint', 'resort', 'hotel', 'shopping', 'nightlife', 'other',
] as const
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number]

export type Provider = 'google' | 'osm' | 'manual'

export interface Attribution {
  text: string
  author: string | null
  author_url: string | null
  license: string | null
  license_url: string | null
}
export interface PhotoRef {
  key: string
  source: 'google' | 'commons' | 'upload'
  width: number | null
  height: number | null
  attribution: Attribution
}
/** in a preview the photo isn't saved yet, so Aureon gives a temporary URL */
export interface PhotoPreview extends PhotoRef {
  url: string
}
export interface OpeningHours {
  weekday_text: string[]
  periods: { open: { day: number; time: string }; close: { day: number; time: string } | null }[]
}

export interface Place {
  id: string
  client_id: string
  name: string
  category: PlaceCategory
  categories: string[]
  address: string | null
  lat: number | null
  lng: number | null
  maps_url: string | null
  canonical_url: string | null
  provider: Provider
  provider_place_id: string | null
  photos: PhotoRef[]
  rating: number | null
  rating_count: number | null
  opening_hours: OpeningHours | null
  website: string | null
  phone: string | null
  attribution: string | null
  refreshed_at: string | null
  provider_stale: boolean
  notes: string
  favorite: boolean
  pinned: boolean
  archived: boolean
  visited: boolean
  last_visited_on: string | null
  visit_count: number
  collection_ids: string[]
  note_ids: string[]
  trip_ids: string[]
  version: number
  created_at: string
  updated_at: string
}

export interface PlacePreview {
  provider: Provider
  provider_place_id: string | null
  name: string
  category: PlaceCategory
  categories: string[]
  address: string | null
  lat: number | null
  lng: number | null
  maps_url: string | null
  canonical_url: string | null
  photos: PhotoPreview[]
  rating: number | null
  rating_count: number | null
  opening_hours: OpeningHours | null
  website: string | null
  phone: string | null
  attribution: string | null
  duplicate_of: string | null
  confidence: 'exact' | 'nearby' | 'parsed'
}

export interface ManualPlace {
  name: string
  category: PlaceCategory
  address?: string | null
  lat?: number | null
  lng?: number | null
  maps_url?: string | null
}

export interface Collection {
  id: string
  client_id: string
  name: string
  icon: string | null
  cover_place_id: string | null
  position: number
  place_count: number
  version: number
  created_at: string
  updated_at: string
}

export type TripStatus = 'planned' | 'active' | 'completed' | 'archived'
export interface Trip {
  id: string
  client_id: string
  name: string
  description: string
  notes: string
  destinations: string[]
  start_date: string | null
  end_date: string | null
  timezone: string
  start_location: { name: string; lat: number; lng: number } | null
  cover_place_id: string | null
  status: TripStatus
  completed_at: string | null
  note_ids: string[]
  task_ids: string[]
  stop_count: number
  visited_count: number
  version: number
  created_at: string
  updated_at: string
}

export type StopStatus = 'planned' | 'visited' | 'skipped'
export interface Stop {
  id: string
  client_id: string
  trip_id: string
  place_id: string
  /** null = Unscheduled (never invented) */
  day: string | null
  position: number
  time: string | null
  duration_min: number | null
  status: StopStatus
  note: string
  calendar_doc_id: string | null
  reminder_doc_id: string | null
  version: number
  created_at: string
  updated_at: string
}

export interface Conflict {
  kind: 'overlap' | 'outside_trip' | 'closed' | 'overfull_day' | 'tight_transfer'
  stop_ids: string[]
  day: string | null
  message: string
}
export interface TripDetail extends Trip {
  stops: Stop[]
  places: Place[]
  conflicts: Conflict[]
}

export interface Leg {
  from_stop: string
  to_stop: string
  distance_km: number
  travel_min: number
  estimate: true
  method: 'haversine' | 'google_routes'
}
export interface Route {
  legs: Leg[]
  order_suggestion: string[]
}

export const AI_ACTIONS = [
  'missed_places', 'nearby', 'hidden_gems', 'temples', 'food', 'family', 'review_itinerary', 'optimize_order',
  'closed_alternatives', 'conflicts', 'fill_days', 'custom',
] as const
export type AiAction = (typeof AI_ACTIONS)[number]
/** actions Aureon answers with Python alone: they never call a model */
export const PYTHON_ONLY: AiAction[] = ['optimize_order', 'conflicts']

export interface Suggestion {
  key: string
  verified: true
  preview: PlacePreview
  reason: string
  relevance: string
  suggested_day: string | null
  suggested_window: { start: string; end: string } | null
  distance_km: number | null
  travel_min: number | null
  estimate: true
  accepted_stop_id: string | null
}
export interface RunStep {
  key: string
  kind: 'python' | 'ai' | 'provider'
  status: string
  duration_ms: number | null
  note: string
}
export interface SuggestionRun {
  id: string
  trip_id: string
  action: AiAction
  instructions: string
  status: 'running' | 'succeeded' | 'failed' | 'cancelled'
  ai_used: boolean
  ai_reason: string | null
  ai_required: boolean
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  cost_usd: number | null
  duration_ms: number | null
  error: string | null
  correlation_id: string
  run_id: string | null
  steps: RunStep[]
  review: string | null
  suggestions: Suggestion[]
  unverified: { name: string; reason: string }[]
  created_at: string
}

export interface AiPrefs {
  enabled_globally: boolean
  consent: boolean
  actions: Partial<Record<AiAction, boolean>>
  model: 'fast' | 'capable'
  budget: { spent_usd: number; limit_usd: number }
}

export interface Providers {
  google: { configured: boolean; routes_enabled: boolean }
  osm: { enabled: boolean }
  attribution: Record<string, string>
}

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}
