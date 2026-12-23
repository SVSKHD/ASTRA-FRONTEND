import { describe, expect, it } from 'vitest'
import {
  addDaysIso, directionsLink, emptyFilter, filterPlaces, findDuplicate, groupStops, haversineKm, isTime, localConflicts,
  looksLikeMapsLink, mapsLink, moveMany, moveStop, scheduleOf, travelEstimate, tripDays, unscheduledPlaces, upcomingTrips,
  validateTrip,
} from '../engine'
import type { Place, Stop, Trip } from '../types'

// fixed days far from "today": these tests never depend on the current date
const D1 = '2031-03-10'
const trip = { start_date: D1, end_date: addDaysIso(D1, 2) }
const stop = (id: string, day: string | null, position: number, extra: Partial<Stop> = {}): Stop => ({
  id, client_id: id, trip_id: 't', place_id: 'p' + id, day, position, time: null, duration_min: null, status: 'planned', note: '',
  calendar_doc_id: null, reminder_doc_id: null, version: 1, created_at: '2031-01-01T00:00:00Z', updated_at: '', ...extra,
})
const place = (id: string, extra: Partial<Place> = {}): Place => ({
  id, client_id: id, name: 'Place ' + id, category: 'attraction', categories: [], address: null, lat: null, lng: null, maps_url: null,
  canonical_url: null, provider: 'manual', provider_place_id: null, photos: [], rating: null, rating_count: null, opening_hours: null,
  website: null, phone: null, attribution: null, refreshed_at: null, provider_stale: false, notes: '', favorite: false, pinned: false,
  archived: false, visited: false, last_visited_on: null, visit_count: 0, collection_ids: [], note_ids: [], trip_ids: [], version: 1,
  created_at: '2031-01-0' + (id.length % 9) + 'T00:00:00Z', updated_at: '', ...extra,
})

describe('trip days and grouping', () => {
  it('lists every trip day, keeps empty days, and never invents a day for undated stops', () => {
    expect(tripDays(trip)).toEqual([D1, '2031-03-11', '2031-03-12'])
    expect(tripDays({ start_date: null, end_date: null })).toEqual([])
    const g = groupStops([stop('a', D1, 1), stop('b', D1, 0), stop('c', null, 0)], trip)
    expect(g.days.map((d) => d.day)).toEqual(tripDays(trip))
    expect(g.days[0].stops.map((s) => s.id)).toEqual(['b', 'a'])
    expect(g.unscheduled.map((s) => s.id)).toEqual(['c'])
  })
  it('keeps a stop dated outside the trip, flagged', () => {
    const g = groupStops([stop('x', '2031-04-01', 0)], trip)
    expect(g.days.find((d) => d.day === '2031-04-01')?.outside).toBe(true)
  })
  it('validates trip dates', () => {
    expect(validateTrip({ name: 'Hampi', start_date: D1, end_date: '2031-03-09' })).toMatch(/ends before/)
    expect(validateTrip({ name: 'Hampi', start_date: null, end_date: D1 })).toMatch(/start date/)
    expect(validateTrip({ name: 'Hampi', start_date: null, end_date: null })).toBeNull()
    expect(validateTrip({ name: ' ' })).toMatch(/name/)
    expect(isTime('09:30')).toBe(true)
    expect(isTime('24:00')).toBe(false)
  })
})

describe('moving stops', () => {
  const stops = [stop('a', D1, 0, { time: '09:00' }), stop('b', D1, 1), stop('c', '2031-03-11', 0), stop('u', null, 0)]
  it('reorders within a day and keeps its time', () => {
    const out = moveStop(stops, trip, 'a', D1, 1)
    const g = groupStops(out, trip)
    expect(g.days[0].stops.map((s) => s.id)).toEqual(['b', 'a'])
    expect(out.find((s) => s.id === 'a')?.time).toBe('09:00')
  })
  it('moving to another day clears the time instead of guessing one', () => {
    const out = moveStop(stops, trip, 'a', '2031-03-11', 0)
    const a = out.find((s) => s.id === 'a')!
    expect(a.day).toBe('2031-03-11')
    expect(a.time).toBeNull()
    expect(groupStops(out, trip).days[1].stops.map((s) => s.id)).toEqual(['a', 'c'])
  })
  it('unscheduling and bulk scheduling', () => {
    expect(moveStop(stops, trip, 'c', null, 0).find((s) => s.id === 'c')?.day).toBeNull()
    const out = moveMany(stops, trip, ['u', 'c'], '2031-03-12')
    expect(groupStops(out, trip).days[2].stops.map((s) => s.id)).toEqual(['c', 'u'])
    const items = scheduleOf(groupStops(out, trip))
    expect(items.filter((i) => i.day === '2031-03-12').map((i) => i.position)).toEqual([0, 1])
  })
  it('flags overlapping visits and stops outside the dates', () => {
    const c = localConflicts([stop('a', D1, 0, { time: '09:00', duration_min: 90 }), stop('b', D1, 1, { time: '10:00' }), stop('z', '2031-05-01', 0)], trip)
    expect(c.map((x) => x.kind).sort()).toEqual(['outside_trip', 'overlap'])
  })
})

describe('distances are estimates', () => {
  it('haversine and travel estimate', () => {
    const hampi = { lat: 15.335, lng: 76.46 }
    const hospet = { lat: 15.269, lng: 76.387 }
    expect(haversineKm(hampi, hospet)).toBeGreaterThan(9)
    expect(haversineKm(hampi, hospet)).toBeLessThan(11)
    const e = travelEstimate(hampi, hospet)
    expect(e.estimate).toBe(true)
    expect(e.min).toBeGreaterThan(15)
  })
})

describe('dashboard sections from saved records only', () => {
  it('filters, sorts with pinned first, and finds duplicates', () => {
    const list = [place('a', { name: 'Virupaksha Temple', category: 'temple', pinned: false }), place('bb', { name: 'Mango Tree', category: 'restaurant', pinned: true }), place('ccc', { name: 'Old', archived: true })]
    expect(filterPlaces(list, { ...emptyFilter(), q: 'virupaksha' }).map((p) => p.id)).toEqual(['a'])
    expect(filterPlaces(list, emptyFilter())[0].id).toBe('bb')
    expect(filterPlaces(list, { ...emptyFilter(), archived: true }).map((p) => p.id)).toEqual(['ccc'])
    const saved = [place('g', { provider: 'google', provider_place_id: 'ChIJ1', name: 'Hampi Bazaar', lat: 15.3351, lng: 76.4601 })]
    expect(findDuplicate(saved, { provider: 'google', provider_place_id: 'ChIJ1', name: 'x', lat: null, lng: null })?.id).toBe('g')
    expect(findDuplicate(saved, { provider: 'osm', provider_place_id: 'N1', name: 'Hampi bazaar!', lat: 15.3352, lng: 76.4602 })?.id).toBe('g')
    expect(findDuplicate(saved, { provider: 'osm', provider_place_id: 'N1', name: 'Hampi Bazaar', lat: 15.4, lng: 76.5 })).toBeNull()
  })
  it('upcoming trips and unscheduled places', () => {
    const t = (id: string, s: string | null, e: string | null, status: Trip['status'] = 'planned') => ({ id, name: id, start_date: s, end_date: e, status }) as Trip
    const trips = [t('later', '2031-06-01', '2031-06-03'), t('past', '2031-01-01', '2031-01-02'), t('soon', '2031-03-01', null), t('flex', null, null), t('done', '2031-04-01', null, 'completed')]
    expect(upcomingTrips(trips, '2031-02-01').map((x) => x.id)).toEqual(['soon', 'later', 'flex'])
    const ps = [place('a', { trip_ids: ['soon'] }), place('b'), place('c', { visited: true }), place('d', { trip_ids: ['done'] })]
    expect(unscheduledPlaces(ps, trips).map((p) => p.id)).toEqual(['b', 'd'])
  })
})

describe('links', () => {
  it('builds Maps links without any key, and recognises Maps links', () => {
    const p = place('a', { provider: 'google', provider_place_id: 'ChIJx', lat: 15.3, lng: 76.4 })
    expect(mapsLink(p)).toContain('query_place_id=ChIJx')
    expect(directionsLink(p, { lat: 1, lng: 2 })).toContain('origin=1%2C2')
    expect(looksLikeMapsLink('https://maps.app.goo.gl/abc123')).toBe(true)
    expect(looksLikeMapsLink('https://www.google.com/maps/place/Hampi/@15.3,76.4,15z')).toBe(true)
    expect(looksLikeMapsLink('https://www.google.co.in/maps/place/x')).toBe(true)
    expect(looksLikeMapsLink('https://evil.com/maps/place/x')).toBe(false)
    expect(looksLikeMapsLink('javascript:alert(1)')).toBe(false)
  })
})
