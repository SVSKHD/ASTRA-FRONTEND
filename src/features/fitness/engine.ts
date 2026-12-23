/**
 * Workout engine: pure, deterministic functions (no AI, no timers of its own). The store calls
 * these; Aureon recomputes records and stats server-side from the same rows, and the server is
 * the authority. Nothing here invents a number: no data gives empty results, never estimates.
 */
import type { PersonalRecord, PreviousSession, RoutineItem, Session, SetType, Tracking, WorkoutSet } from './types'

export const KG_PER_LB = 0.45359237
export type WeightUnit = 'kg' | 'lb'
export const toKg = (v: number, unit: WeightUnit) => (unit === 'kg' ? v : Math.round((v * KG_PER_LB) * 100) / 100)
export const fromKg = (kg: number, unit: WeightUnit) => (unit === 'kg' ? kg : Math.round((kg / KG_PER_LB) * 10) / 10)
export function fmtWeight(kg: number | null | undefined, unit: WeightUnit): string {
  if (kg == null) return ''
  const v = fromKg(kg, unit)
  return (Number.isInteger(v) ? String(v) : v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, '')) + ' ' + unit
}
export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** seconds actually trained: wall time minus paused time (also while paused right now) */
export function elapsedSeconds(s: Pick<Session, 'started_at' | 'ended_at' | 'paused_at' | 'paused_seconds'>, now: number): number {
  const start = Date.parse(s.started_at)
  const end = s.ended_at ? Date.parse(s.ended_at) : now
  const pausedNow = s.paused_at && !s.ended_at ? Math.max(0, now - Date.parse(s.paused_at)) : 0
  return Math.max(0, Math.floor((end - start - pausedNow) / 1000) - (s.paused_seconds || 0))
}
/** rest timer: a deadline, so it stays right after a reload, a sleeping tab or another device */
export const restRemaining = (until: number | null, now: number) => (until == null ? 0 : Math.max(0, Math.ceil((until - now) / 1000)))

export interface SetInput {
  reps: string
  kg: string
  seconds: string
}
export type SetCheck = { ok: true; reps: number | null; weight_kg: number | null; duration_s: number | null } | { ok: false; error: string }
/** validate what was typed for one set (weight already in the person's unit) */
export function checkSet(i: SetInput, tracking: Tracking, unit: WeightUnit): SetCheck {
  const num = (s: string) => (s.trim() === '' ? null : Number(s.trim().replace(',', '.')))
  const reps = num(i.reps)
  const w = num(i.kg)
  const sec = num(i.seconds)
  const needReps = tracking === 'weight_reps' || tracking === 'reps'
  const needTime = tracking === 'duration' || tracking === 'distance_duration' || tracking === 'weight_duration'
  if (reps != null && (!Number.isInteger(reps) || reps < 0 || reps > 1000)) return { ok: false, error: 'Reps must be a whole number from 0 to 1000' }
  if (w != null && (!Number.isFinite(w) || w < 0 || toKg(w, unit) > 1500)) return { ok: false, error: `Weight must be between 0 and ${fmtWeight(1500, unit)}` }
  if (sec != null && (!Number.isInteger(sec) || sec <= 0 || sec > 86400)) return { ok: false, error: 'Time must be whole seconds, up to 24 hours' }
  if (needReps && reps == null) return { ok: false, error: 'Enter the reps' }
  if (needTime && sec == null) return { ok: false, error: 'Enter the time' }
  if (tracking === 'weight_reps' && w == null) return { ok: false, error: 'Enter the weight (0 for bodyweight)' }
  return { ok: true, reps, weight_kg: w == null ? null : toKg(w, unit), duration_s: sec }
}

/** default tracking from a catalogue category / equipment */
export function trackingFor(category: string, equipment: string): Tracking {
  if (category === 'cardio') return 'duration'
  if (category === 'stretching' || category === 'mobility') return 'duration'
  if (equipment === 'body only' || equipment === 'bands' || equipment === 'foam roll') return 'reps'
  return 'weight_reps'
}

/* ---------- plan → the sets to do ---------- */
export interface PlannedSet {
  position: number
  exercise_ref: string
  set_index: number
  set_type: SetType
  group_key: string | null
  reps: number | null
  reps_max: number | null
  weight_kg: number | null
  duration_s: number | null
  rest_s: number
  /** index of the parent normal set for drop sets */
  drop_of: number | null
  /** drop sets planned as a share of the parent set's weight (used when the parent has no planned weight) */
  weight_pct?: number | null
}
/** expand a routine's items into the sets to do, including drop-set steps */
export function planSets(items: RoutineItem[]): PlannedSet[] {
  const out: PlannedSet[] = []
  for (const it of [...items].sort((a, b) => a.position - b.position)) {
    let k = 0
    for (let s = 0; s < Math.max(1, it.sets); s++) {
      const base = out.length
      out.push({
        position: it.position,
        exercise_ref: it.exercise_ref,
        set_index: k++,
        set_type: it.set_type,
        group_key: it.group_key,
        reps: it.reps_min,
        reps_max: it.reps_max,
        weight_kg: it.weight_kg,
        duration_s: it.duration_s,
        rest_s: it.rest_s ?? 90,
        drop_of: null,
      })
      for (const d of it.drop_sets ?? []) {
        const w = d.weight_kg ?? (d.weight_pct != null && it.weight_kg != null ? Math.round(it.weight_kg * d.weight_pct) / 100 : null)
        out.push({ position: it.position, exercise_ref: it.exercise_ref, set_index: k++, set_type: 'drop', group_key: it.group_key, reps: d.reps, reps_max: null, weight_kg: w, duration_s: null, rest_s: 0, drop_of: base, weight_pct: d.weight_pct ?? null })
      }
    }
  }
  return out
}
/**
 * Supersets: positions that share a group_key are done back to back, round by round, with rest
 * only after the last one in the round. Returns the order of positions to visit.
 */
export function supersetOrder(items: RoutineItem[]): number[][] {
  const groups: number[][] = []
  const byKey = new Map<string, number[]>()
  for (const it of [...items].sort((a, b) => a.position - b.position)) {
    if (!it.group_key) groups.push([it.position])
    else if (byKey.has(it.group_key)) byKey.get(it.group_key)!.push(it.position)
    else {
      const g = [it.position]
      byKey.set(it.group_key, g)
      groups.push(g)
    }
  }
  return groups
}
/** rest after a set: none between superset partners, the item's rest after the round */
export function restAfter(items: RoutineItem[], position: number): number {
  const it = items.find((x) => x.position === position)
  if (!it) return 90
  if (it.group_key) {
    const partners = items.filter((x) => x.group_key === it.group_key).sort((a, b) => a.position - b.position)
    if (partners[partners.length - 1].position !== position) return 0
  }
  return it.rest_s ?? 90
}

/* ---------- comparison and records (immediate feedback; Aureon is the authority) ---------- */
const working = (s: WorkoutSet) => s.completed && s.set_type !== 'warmup'
export const volumeOf = (sets: WorkoutSet[]) => sets.filter(working).reduce((v, s) => v + (s.reps ?? 0) * (s.weight_kg ?? 0), 0)

/** last time's sets for one exercise, in order */
export function previousFor(prev: PreviousSession[], ref: string): WorkoutSet[] {
  for (const p of prev) {
    const sets = p.sets.filter((s) => s.exercise_ref === ref && s.completed).sort((a, b) => a.set_index - b.set_index)
    if (sets.length) return sets
  }
  return []
}

export interface NewRecord {
  kind: PersonalRecord['kind']
  value: number
  previous: number | null
}
/**
 * Does this just-completed set beat the person's records for the exercise? `records` are the
 * server's computed records before this session; `sessionSets` are this session's sets so far.
 */
export function recordsBeaten(set: WorkoutSet, records: PersonalRecord[], sessionSets: WorkoutSet[]): NewRecord[] {
  if (!working(set)) return []
  const mine = records.filter((r) => r.exercise_ref === set.exercise_ref)
  const best = (k: PersonalRecord['kind']) => mine.find((r) => r.kind === k)?.value ?? null
  const earlier = sessionSets.filter((s) => s.exercise_ref === set.exercise_ref && working(s) && s.client_id !== set.client_id)
  const out: NewRecord[] = []
  const beat = (kind: PersonalRecord['kind'], v: number | null, earlierBest: number) => {
    if (v == null || v <= 0) return
    const prev = best(kind)
    // a first-ever set has nothing to beat: it is not announced as a record
    if (prev != null && v > prev && v > earlierBest) out.push({ kind, value: v, previous: prev })
  }
  beat('max_weight', set.weight_kg, Math.max(0, ...earlier.map((s) => s.weight_kg ?? 0)))
  beat('max_reps', set.weight_kg ? null : set.reps, Math.max(0, ...earlier.filter((s) => !s.weight_kg).map((s) => s.reps ?? 0)))
  beat('max_duration', set.duration_s, Math.max(0, ...earlier.map((s) => s.duration_s ?? 0)))
  return out
}
/** the number shown for a set: working sets count 1, 2, 3…; warm-ups show W and drop steps ↓ */
export function setNumber(types: SetType[], k: number): string {
  const t = types[k]
  if (t === 'warmup') return 'W'
  if (t === 'drop') return '↓'
  return String(types.slice(0, k + 1).filter((x) => x !== 'warmup' && x !== 'drop').length)
}
/** a drop step's weight from its parent set, rounded to 0.5 kg */
export function dropWeight(parentKg: number | null | undefined, pct: number | null | undefined): number | null {
  if (parentKg == null || pct == null) return null
  return Math.round((parentKg * pct) / 50) / 2
}
export const RECORD_LABEL: Record<PersonalRecord['kind'], string> = {
  max_weight: 'Heaviest',
  max_reps: 'Most reps',
  max_volume: 'Best session volume',
  max_duration: 'Longest',
}

/** strength progression from history: the heaviest working set per session, oldest first */
export function progression(history: PreviousSession[], ref: string): { at: string; kg: number; reps: number }[] {
  const pts: { at: string; kg: number; reps: number }[] = []
  for (const h of history) {
    const sets = h.sets.filter((s) => s.exercise_ref === ref && working(s) && s.weight_kg != null)
    if (!sets.length) continue
    const top = sets.reduce((a, b) => ((b.weight_kg ?? 0) > (a.weight_kg ?? 0) || ((b.weight_kg ?? 0) === (a.weight_kg ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a))
    pts.push({ at: h.started_at, kg: top.weight_kg!, reps: top.reps ?? 0 })
  }
  return pts.sort((a, b) => a.at.localeCompare(b.at))
}

/* ---------- dates ---------- */
/** Monday = 0, as Aureon's programs */
export const weekdayMon0 = (iso: string) => (new Date(iso + 'T12:00:00').getDay() + 6) % 7
export function addDaysIso(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
export const mondayOf = (iso: string) => addDaysIso(iso, -weekdayMon0(iso))
