import { describe, expect, it } from 'vitest'
import { parsePlaces, placesIntentChanges } from '../voice'
import { parseFitness } from '@/features/fitness/voice'

describe('places voice commands', () => {
  it.each([
    ['Open places to visit', { intent: 'open_places' }],
    ['places to visit', { intent: 'open_places' }],
    ['Show my upcoming trips', { intent: 'upcoming_trips' }],
    ['Open my Goa trip', { intent: 'open_trip', name: 'goa' }],
    ['show the Hampi trip.', { intent: 'open_trip', name: 'hampi' }],
    ['Add this place to my trip', { intent: 'add_place_to_trip', trip: null }],
    ['add this place to my Goa trip', { intent: 'add_place_to_trip', trip: 'goa' }],
    ["Show today's travel plan", { intent: 'today_plan' }],
    ['చూడవలసిన ప్రదేశాలు తెరువు', { intent: 'open_places' }],
    ['నా రాబోయే ట్రిప్స్ చూపించు', { intent: 'upcoming_trips' }],
    ['గోవా ట్రిప్ తెరువు', { intent: 'open_trip', name: 'గోవా' }],
    ['ఈ ప్రదేశాన్ని నా ట్రిప్‌కి జోడించు', { intent: 'add_place_to_trip', trip: null }],
    ['ఈరోజు ప్రయాణ ప్రణాళిక చూపించు', { intent: 'today_plan' }],
  ])('%s', (text, want) => {
    expect(parsePlaces(text)).toEqual(want)
  })
  it('stays out of tasks, fitness and anything unclear', () => {
    for (const t of ['add milk to my list', 'start my workout', 'log 12 reps', 'what is the weather', 'add a task to book tickets', 'open notes', ''])
      expect(parsePlaces(t)).toBeNull()
    expect(parseFitness('open my goa trip')).toBeNull()
  })
  it('only adding a place changes data', () => {
    expect(placesIntentChanges({ intent: 'add_place_to_trip', trip: null })).toBe(true)
    expect(placesIntentChanges({ intent: 'open_trip', name: 'x' })).toBe(false)
  })
})
