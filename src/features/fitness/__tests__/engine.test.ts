import { describe, expect, it } from 'vitest'
import { checkSet, elapsedSeconds, fmtWeight, planSets, previousFor, progression, recordsBeaten, restAfter, restRemaining, supersetOrder, toKg, weekdayMon0, addDaysIso, setNumber, dropWeight } from '../engine'
import type { PersonalRecord, RoutineItem, WorkoutSet } from '../types'

const item = (o: Partial<RoutineItem>): RoutineItem => ({ exercise_ref: 'cat:A', position: 0, group_key: null, set_type: 'normal', sets: 3, reps_min: 8, reps_max: 12, weight_kg: 50, duration_s: null, rest_s: 90, drop_sets: [], notes: '', ...o })
const set = (o: Partial<WorkoutSet>): WorkoutSet => ({ id: 1, client_id: 'c' + Math.random(), exercise_ref: 'cat:A', exercise_name: 'A', exercise_position: 0, set_index: 0, set_type: 'normal', group_key: null, parent_set_id: null, reps: 10, weight_kg: 50, duration_s: null, distance_m: null, rpe: null, rest_s: null, completed: true, completed_at: '2026-01-01T10:00:00Z', substituted_from: null, notes: '', updated_at: '', ...o })

describe('workout engine', () => {
  it('elapsed time excludes pauses, including a pause in progress', () => {
    const t0 = Date.parse('2026-01-01T10:00:00Z')
    expect(elapsedSeconds({ started_at: '2026-01-01T10:00:00Z', ended_at: null, paused_at: null, paused_seconds: 60 }, t0 + 600_000)).toBe(540)
    expect(elapsedSeconds({ started_at: '2026-01-01T10:00:00Z', ended_at: null, paused_at: '2026-01-01T10:05:00Z', paused_seconds: 0 }, t0 + 600_000)).toBe(300)
  })
  it('rest timer is a deadline', () => {
    expect(restRemaining(1000 + 60_000, 1000)).toBe(60)
    expect(restRemaining(1000, 5000)).toBe(0)
    expect(restRemaining(null, 0)).toBe(0)
  })
  it('validates sets and converts pounds', () => {
    expect(checkSet({ reps: '10', kg: '100', seconds: '' }, 'weight_reps', 'lb')).toEqual({ ok: true, reps: 10, weight_kg: 45.36, duration_s: null })
    expect(checkSet({ reps: '', kg: '20', seconds: '' }, 'weight_reps', 'kg').ok).toBe(false)
    expect(checkSet({ reps: '1.5', kg: '', seconds: '' }, 'reps', 'kg').ok).toBe(false)
    expect(checkSet({ reps: '', kg: '', seconds: '45' }, 'duration', 'kg')).toEqual({ ok: true, reps: null, weight_kg: null, duration_s: 45 })
    expect(toKg(10, 'kg')).toBe(10)
    expect(fmtWeight(45.36, 'lb')).toBe('100 lb')
  })
  it('expands drop sets and supersets', () => {
    const plan = planSets([item({ sets: 1, drop_sets: [{ weight_pct: 80, reps: 8 }] })])
    expect(plan.map((p) => [p.set_type, p.weight_kg])).toEqual([['normal', 50], ['drop', 40]])
    const items = [item({ position: 0, group_key: 'A' }), item({ position: 1, group_key: 'A' }), item({ position: 2 })]
    expect(supersetOrder(items)).toEqual([[0, 1], [2]])
    expect(restAfter(items, 0)).toBe(0)
    expect(restAfter(items, 1)).toBe(90)
  })
  it('previous workout and records come only from real sets', () => {
    const prev = [{ session_id: 's1', started_at: '2026-01-01T10:00:00Z', sets: [set({ set_index: 1, weight_kg: 60 }), set({ set_index: 0, weight_kg: 55 })] }]
    expect(previousFor(prev, 'cat:A').map((s) => s.weight_kg)).toEqual([55, 60])
    expect(previousFor(prev, 'cat:B')).toEqual([])
    const records: PersonalRecord[] = [{ exercise_ref: 'cat:A', exercise_name: 'A', kind: 'max_weight', value: 60, reps: 8, weight_kg: 60, session_id: 's1', set_id: 1, achieved_at: '' }]
    expect(recordsBeaten(set({ weight_kg: 62.5 }), records, [])).toEqual([{ kind: 'max_weight', value: 62.5, previous: 60 }])
    expect(recordsBeaten(set({ weight_kg: 60 }), records, [])).toEqual([])
    expect(recordsBeaten(set({ weight_kg: 70, set_type: 'warmup' }), records, [])).toEqual([])
    // the first time is not a record: there was nothing to beat
    expect(recordsBeaten(set({ weight_kg: 100 }), [], [])).toEqual([])
    expect(progression(prev, 'cat:A')).toEqual([{ at: '2026-01-01T10:00:00Z', kg: 60, reps: 10 }])
  })
  it('Monday-first weeks', () => {
    expect(weekdayMon0('2024-01-01')).toBe(0) // a Monday
    expect(addDaysIso('2024-02-28', 2)).toBe('2024-03-01')
  })
  it('numbers working sets and derives drop weights', () => {
    const t = ['warmup', 'normal', 'drop', 'normal', 'drop'] as const
    expect([0, 1, 2, 3, 4].map((k) => setNumber([...t], k))).toEqual(['W', '1', '↓', '2', '↓'])
    expect(dropWeight(30, 80)).toBe(24)
    expect(dropWeight(62.5, 80)).toBe(50)
    expect(dropWeight(null, 80)).toBeNull()
  })
})
