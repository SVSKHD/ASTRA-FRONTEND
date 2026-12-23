/**
 * Deterministic planning logic for Places & trips: no network, no AI, no clock (today is passed in).
 * Aureon computes the same things on the server; the app uses these for instant feedback while a
 * change is saving. Nothing here invents a date or time: an unscheduled stop stays unscheduled.
 */
import type { Conflict, Place, Stop, Trip } from './types'
import { fold, normName } from './normalize'
export { normName }

const DAY_MS = 864e5
const iso = (d: Date) => d.toISOString().slice(0, 10)
const parse = (s: string) => new Date(s + 'T00:00:00Z')
export const addDaysIso = (s: string, n: number) => iso(new Date(parse(s).getTime() + n * DAY_MS))
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY_MS)

export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s
export const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** the trip's days, start to end (at most 60); none when the dates are flexible */
export function tripDays(t: Pick<Trip, 'start_date' | 'end_date'>): string[] {
  if (!t.start_date) return []
  const end = t.end_date && t.end_date >= t.start_date ? t.end_date : t.start_date
  const n = Math.min(daysBetween(t.start_date, end), 59)
  return Array.from({ length: n + 1 }, (_, i) => addDaysIso(t.start_date!, i))
}

export function validateTrip(t: { name?: string; start_date?: string | null; end_date?: string | null }): string | null {
  if (!t.name?.trim()) return 'Give the trip a name'
  if (t.start_date && !isIsoDate(t.start_date)) return 'Start date isn’t a valid date'
  if (t.end_date && !isIsoDate(t.end_date)) return 'End date isn’t a valid date'
  if (t.end_date && !t.start_date) return 'Set a start date, or leave both dates empty for flexible dates'
  if (t.start_date && t.end_date && t.end_date < t.start_date) return 'The trip ends before it starts'
  if (t.start_date && t.end_date && daysBetween(t.start_date, t.end_date) > 59) return 'Trips can be up to 60 days'
  return null
}

const byOrder = (a: Stop, b: Stop) => a.position - b.position || (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.created_at.localeCompare(b.created_at)

export interface DayGroup {
  day: string
  stops: Stop[]
  /** a day with stops that lies outside the trip's dates (kept, flagged) */
  outside: boolean
}
/** stops by day: every trip day (empty ones too), days outside the range, then Unscheduled */
export function groupStops(stops: Stop[], t: Pick<Trip, 'start_date' | 'end_date'>): { days: DayGroup[]; unscheduled: Stop[] } {
  const range = tripDays(t)
  const by = new Map<string, Stop[]>(range.map((d) => [d, []]))
  const unscheduled: Stop[] = []
  for (const s of stops) {
    if (!s.day) unscheduled.push(s)
    else by.set(s.day, [...(by.get(s.day) ?? []), s])
  }
  const days = [...by.keys()].sort().map((day) => ({ day, stops: by.get(day)!.sort(byOrder), outside: !range.includes(day) }))
  return { days, unscheduled: unscheduled.sort(byOrder) }
}

export interface ScheduleItem {
  id: string
  day: string | null
  position: number
  time?: string | null
}
/** the whole schedule as Aureon's PUT /schedule takes it, positions 0..n per day */
export function scheduleOf(groups: { days: DayGroup[]; unscheduled: Stop[] }): ScheduleItem[] {
  const out: ScheduleItem[] = []
  for (const g of groups.days) g.stops.forEach((s, i) => out.push({ id: s.id, day: g.day, position: i }))
  groups.unscheduled.forEach((s, i) => out.push({ id: s.id, day: null, position: i }))
  return out
}

/**
 * Move one stop to a day (null = Unscheduled) at an index. The time is kept only when the day is
 * unchanged; moving to another day clears it (a time belongs to its day, and is never guessed).
 */
export function moveStop(stops: Stop[], t: Pick<Trip, 'start_date' | 'end_date'>, id: string, toDay: string | null, toIndex: number): Stop[] {
  const s = stops.find((x) => x.id === id)
  if (!s) return stops
  const moved: Stop = { ...s, day: toDay, time: s.day === toDay ? s.time : null }
  const rest = stops.filter((x) => x.id !== id)
  const g = groupStops(rest, t)
  const list = toDay ? (g.days.find((d) => d.day === toDay)?.stops ?? []) : g.unscheduled
  const at = Math.max(0, Math.min(toIndex, list.length))
  const ordered = [...list.slice(0, at), moved, ...list.slice(at)]
  const pos = new Map(ordered.map((x, i) => [x.id, i]))
  return [...rest.map((x) => (x.day === toDay && pos.has(x.id) ? { ...x, position: pos.get(x.id)! } : x)), { ...moved, position: pos.get(id)! }]
}

/** bulk scheduling: put several stops on one day (appended in their current order) */
export function moveMany(stops: Stop[], t: Pick<Trip, 'start_date' | 'end_date'>, ids: string[], toDay: string | null): Stop[] {
  let out = stops
  const order = groupStops(stops, t)
  const flat = [...order.days.flatMap((d) => d.stops), ...order.unscheduled].filter((s) => ids.includes(s.id))
  for (const s of flat) {
    const g = groupStops(out, t)
    const n = toDay ? (g.days.find((d) => d.day === toDay)?.stops.filter((x) => x.id !== s.id).length ?? 0) : g.unscheduled.filter((x) => x.id !== s.id).length
    out = moveStop(out, t, s.id, toDay, n)
  }
  return out
}

/** great-circle distance in km */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (x: number) => (x * Math.PI) / 180
  const dLat = r(b.lat - a.lat)
  const dLng = r(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}
/** an estimate only: straight line × 1.3 for roads at 30 km/h; always shown as "about" */
export function travelEstimate(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const km = haversineKm(a, b) * 1.3
  return { km: Math.round(km * 10) / 10, min: Math.max(1, Math.round((km / 30) * 60)), estimate: true as const }
}
export const hasCoords = (p: { lat: number | null; lng: number | null } | null | undefined): p is { lat: number; lng: number } =>
  !!p && typeof p.lat === 'number' && typeof p.lng === 'number'

/** quick local checks while saving (Aureon's list is the one shown once it answers) */
export function localConflicts(stops: Stop[], t: Pick<Trip, 'start_date' | 'end_date'>): Conflict[] {
  const out: Conflict[] = []
  const range = tripDays(t)
  for (const s of stops) if (s.day && range.length && !range.includes(s.day)) out.push({ kind: 'outside_trip', stop_ids: [s.id], day: s.day, message: 'Outside the trip’s dates' })
  const timed = stops.filter((s) => s.day && s.time).sort((a, b) => (a.day! + a.time!).localeCompare(b.day! + b.time!))
  for (let i = 1; i < timed.length; i++) {
    const a = timed[i - 1]
    const b = timed[i]
    if (a.day !== b.day || a.duration_min == null) continue
    if (toMin(a.time!) + a.duration_min > toMin(b.time!)) out.push({ kind: 'overlap', stop_ids: [a.id, b.id], day: a.day, message: 'These visits overlap' })
  }
  return out
}

/* ---------- the Places dashboard ---------- */

export type PlaceSort = 'recent' | 'name' | 'rating' | 'visited'
export interface PlaceFilter {
  q: string
  category: string
  collection: string
  sort: PlaceSort
  archived: boolean
}
export const emptyFilter = (): PlaceFilter => ({ q: '', category: '', collection: '', sort: 'recent', archived: false })

export function filterPlaces(list: Place[], f: PlaceFilter): Place[] {
  const words = fold(f.q).split(/\s+/).filter(Boolean)
  const out = list.filter((p) => {
    if (p.archived !== f.archived) return false
    if (f.category && p.category !== f.category) return false
    if (f.collection && !p.collection_ids.includes(f.collection)) return false
    if (!words.length) return true
    const hay = fold([p.name, p.address ?? '', p.category, ...p.categories, p.notes].join(' '))
    return words.every((w) => hay.includes(w))
  })
  const cmp: Record<PlaceSort, (a: Place, b: Place) => number> = {
    recent: (a, b) => b.created_at.localeCompare(a.created_at),
    name: (a, b) => a.name.localeCompare(b.name),
    rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name),
    visited: (a, b) => (b.last_visited_on ?? '').localeCompare(a.last_visited_on ?? '') || a.name.localeCompare(b.name),
  }
  return out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || cmp[f.sort](a, b))
}

/** trips still ahead or under way, soonest first; flexible-date trips after dated ones */
export function upcomingTrips(trips: Trip[], today: string): Trip[] {
  return trips
    .filter((t) => (t.status === 'planned' || t.status === 'active') && (!t.end_date || t.end_date >= today) && (!t.start_date || (t.end_date ?? t.start_date) >= today))
    .sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999') || a.name.localeCompare(b.name))
}
/** saved places that aren't in any planned trip and not visited yet */
export function unscheduledPlaces(places: Place[], trips: Trip[]): Place[] {
  const live = new Set(trips.filter((t) => t.status === 'planned' || t.status === 'active').map((t) => t.id))
  return places.filter((p) => !p.archived && !p.visited && !p.trip_ids.some((id) => live.has(id)))
}

/** a likely duplicate already saved: same provider id, or the same name within 75 m */
export function findDuplicate(places: Place[], c: { provider_place_id: string | null; provider: string; name: string; lat: number | null; lng: number | null }): Place | null {
  if (c.provider_place_id) {
    const same = places.find((p) => p.provider === c.provider && p.provider_place_id === c.provider_place_id)
    if (same) return same
  }
  const n = normName(c.name)
  return places.find((p) => normName(p.name) === n && hasCoords(p) && hasCoords(c) && haversineKm(p, c) <= 0.075) ?? null
}

/* ---------- links (opening Google Maps in the browser needs no key) ---------- */

export function mapsLink(p: Pick<Place, 'name' | 'lat' | 'lng' | 'canonical_url' | 'maps_url' | 'provider' | 'provider_place_id'>): string | null {
  if (p.canonical_url) return p.canonical_url
  const query = hasCoords(p) ? `${p.lat},${p.lng}` : p.name
  if (!query) return p.maps_url
  const u = new URL('https://www.google.com/maps/search/')
  u.searchParams.set('api', '1')
  u.searchParams.set('query', query)
  if (p.provider === 'google' && p.provider_place_id) u.searchParams.set('query_place_id', p.provider_place_id)
  return u.toString()
}
export function directionsLink(p: Pick<Place, 'name' | 'lat' | 'lng' | 'provider' | 'provider_place_id'>, from?: { lat: number; lng: number } | null): string {
  const u = new URL('https://www.google.com/maps/dir/')
  u.searchParams.set('api', '1')
  u.searchParams.set('destination', hasCoords(p) ? `${p.lat},${p.lng}` : p.name)
  if (p.provider === 'google' && p.provider_place_id) u.searchParams.set('destination_place_id', p.provider_place_id)
  if (from) u.searchParams.set('origin', `${from.lat},${from.lng}`)
  return u.toString()
}
/** a quick, local check that pasted text looks like a Google Maps link (Aureon validates for real) */
export function looksLikeMapsLink(s: string): boolean {
  try {
    const u = new URL(s.trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    const h = u.hostname.toLowerCase()
    return h === 'maps.app.goo.gl' || (h === 'goo.gl' && u.pathname.startsWith('/maps')) || h === 'maps.google.com' || /(^|\.)google\.[a-z.]{2,6}$/.test(h) && u.pathname.startsWith('/maps')
  } catch {
    return false
  }
}

/* ---------- formatting ---------- */
export const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`)
export const fmtMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`)
export function tripRange(t: Pick<Trip, 'start_date' | 'end_date'>, fmt: (d: string) => string): string {
  if (!t.start_date) return 'Flexible dates'
  if (!t.end_date || t.end_date === t.start_date) return fmt(t.start_date)
  return `${fmt(t.start_date)} – ${fmt(t.end_date)}`
}
