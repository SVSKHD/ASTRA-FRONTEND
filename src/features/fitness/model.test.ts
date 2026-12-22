import { describe, expect, it } from 'vitest'
import data from './exercises.json'
import { filterExercises, makeSet, remainingSeconds, sessionStats } from './model'

describe('fitness catalogue', () => {
  it('ships 897 distinct real exercise entries, with no third-party media references', () => {
    expect(data.length).toBe(897)
    expect(new Set(data.map(e => e.id)).size).toBe(data.length)
    expect(data.every(e => e.name && Array.isArray(e.instructions) && e.primaryMuscles.length > 0)).toBe(true)
    expect(data.some(e => 'images' in e || 'media' in e)).toBe(false)
    expect(data.filter(e => !e.instructions.length).map(e => e.id)).toEqual(['Iron_Cross', 'Side_Jackknife'])
  })
  it('combines search terms and filters including secondary muscles', () => {
    const found = filterExercises(data, { query: 'dumbbell press', muscle: 'triceps', equipment: 'dumbbell', category: 'strength' })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every(e => e.name.toLowerCase().includes('press') && [...e.primaryMuscles, ...e.secondaryMuscles].includes('triceps'))).toBe(true)
    expect(filterExercises(data, { query: 'zzzz-no-exercise', muscle: '', equipment: '', category: '' })).toEqual([])
  })
})
describe('fitness logging', () => {
  it('accepts user-entered reps, load, or duration, including bodyweight', () => {
    expect(makeSet('a', '12', '0', '', '1')).toEqual({ id: '1', exerciseId: 'a', reps: 12, kg: 0, seconds: null })
    expect(makeSet('b', '', '', '30', '2')).toEqual({ id: '2', exerciseId: 'b', reps: null, kg: null, seconds: 30 })
  })
  it.each([['', '', ''], ['0', '', ''], ['1.5', '', ''], ['10', '-1', ''], ['10', 'Infinity', ''], ['', '2', '30'], ['', '', '-5']])('rejects invalid input %s %s %s', (reps, kg, sec) => {
    expect(makeSet('a', reps, kg, sec, 'id')).toBeNull()
  })
  it('uses a deadline instead of counting ticks, including suspended tabs', () => {
    expect(remainingSeconds(60000, 501)).toBe(60)
    expect(remainingSeconds(60000, 45000)).toBe(15)
    expect(remainingSeconds(60000, 66000)).toBe(0)
    expect(remainingSeconds(null, 0)).toBe(0)
  })
  it('calculates only logged volumes, sets, duration and sessions', () => {
    const set = makeSet('a', '10', '20', '', '1')!
    expect(sessionStats([{ id: 'a', kind: 'session', name: 'Training', started: '2020-01-01T10:00:00Z', finished: '2020-01-01T10:15:00Z', sets: [set] }])).toEqual({ sessions: 1, sets: 1, minutes: 15, volumeKg: 200 })
    expect(sessionStats([])).toEqual({ sessions: 0, sets: 0, minutes: 0, volumeKg: 0 })
  })
})
