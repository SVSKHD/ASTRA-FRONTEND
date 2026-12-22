export interface Exercise {
  id: string
  name: string
  level: string
  equipment: string
  primaryMuscles: string[]
  secondaryMuscles: string[]
  instructions: string[]
  category: string
}

export interface Routine {
  id: string
  kind: 'routine'
  name: string
  exerciseIds: string[]
  updated: string
}

export interface WorkoutSet {
  id: string
  exerciseId: string
  reps: number | null
  kg: number | null
  seconds: number | null
}

export interface WorkoutSession {
  id: string
  kind: 'session'
  name: string
  started: string
  finished: string
  sets: WorkoutSet[]
}

export type FitnessRecord = Routine | WorkoutSession
export interface ExerciseFilters {
  query: string
  muscle: string
  equipment: string
  category: string
}

export function filterExercises(exercises: Exercise[], filters: ExerciseFilters) {
  const words = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return exercises.filter(e => {
    const haystack = [e.name, e.equipment, e.category, e.level, ...e.primaryMuscles, ...e.secondaryMuscles].join(' ').toLowerCase()
    return words.every(w => haystack.includes(w))
      && (!filters.muscle || e.primaryMuscles.includes(filters.muscle) || e.secondaryMuscles.includes(filters.muscle))
      && (!filters.equipment || e.equipment === filters.equipment)
      && (!filters.category || e.category === filters.category)
  })
}

export function makeSet(exerciseId: string, reps: string, kg: string, seconds: string, id: string): WorkoutSet | null {
  const number = (s: string) => s.trim() === '' ? null : Number(s)
  const r = number(reps), k = number(kg), t = number(seconds)
  if (!exerciseId || !id || (r === null && t === null)) return null
  if (r !== null && (!Number.isInteger(r) || r <= 0 || r > 10000)) return null
  if (t !== null && (!Number.isInteger(t) || t <= 0 || t > 86400)) return null
  if (k !== null && (!Number.isFinite(k) || k < 0 || k > 10000 || r === null)) return null
  return { id, exerciseId, reps: r, kg: k, seconds: t }
}

export function remainingSeconds(deadline: number | null, now: number) {
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000))
}

export function sessionStats(sessions: WorkoutSession[]) {
  const sets = sessions.flatMap(s => s.sets)
  return {
    sessions: sessions.length,
    sets: sets.length,
    minutes: Math.round(sessions.reduce((sum, s) => sum + Math.max(0, Date.parse(s.finished) - Date.parse(s.started)), 0) / 60000),
    volumeKg: sets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.kg ?? 0), 0),
  }
}
