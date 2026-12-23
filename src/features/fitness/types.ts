/**
 * Fitness wire types: exactly the shapes in docs/fitness-api.md (snake_case, as Aureon sends them).
 * Weights are kg, durations seconds, distances metres; the app converts only for display.
 */
export const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings',
  'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
] as const
export type Muscle = (typeof MUSCLES)[number]

export const EQUIPMENT = [
  'body only', 'barbell', 'dumbbell', 'kettlebells', 'cable', 'machine', 'bands', 'e-z curl bar',
  'exercise ball', 'medicine ball', 'foam roll', 'other',
] as const
export type Equipment = (typeof EQUIPMENT)[number]

export type Level = 'beginner' | 'intermediate' | 'expert'
export type Tracking = 'weight_reps' | 'reps' | 'duration' | 'distance_duration' | 'weight_duration'
export type SetType = 'normal' | 'warmup' | 'drop' | 'failure'

export interface Exercise {
  id: string
  ref: string
  name: string
  description: string
  category: string
  level: Level
  mechanic: 'compound' | 'isolation' | null
  force: 'push' | 'pull' | 'static' | null
  equipment: string[]
  primary_muscles: string[]
  secondary_muscles: string[]
  instructions: string[]
  based_on: string | null
  tracking: Tracking
  created_at: string
  updated_at: string
}

export interface DropStep {
  weight_pct?: number
  weight_kg?: number
  reps: number
}
export interface RoutineItem {
  exercise_ref: string
  position: number
  group_key: string | null
  set_type: SetType
  sets: number
  reps_min: number | null
  reps_max: number | null
  weight_kg: number | null
  duration_s: number | null
  rest_s: number | null
  drop_sets: DropStep[]
  notes: string
}
export type RoutineKind = 'custom' | 'push' | 'pull' | 'legs' | 'upper' | 'lower' | 'full_body'
export interface Routine {
  id: string
  name: string
  notes: string
  kind: RoutineKind
  items: RoutineItem[]
  version: number
  created_at: string
  updated_at: string
}

export interface ProgramDay {
  weekday: number // Monday = 0
  routine_id: string | null // null = rest
}
export interface Program {
  id: string
  name: string
  kind: 'ppl' | 'upper_lower' | 'full_body' | 'custom'
  weeks: number | null
  schedule: ProgramDay[]
  starts_on: string
  active: boolean
  rest_policy: { min_rest_days_same_muscle?: number }
  version: number
  created_at: string
  updated_at: string
}

export interface Scheduled {
  id: string
  scheduled_on: string
  start_time: string | null
  timezone: string
  routine_id: string | null
  program_id: string | null
  kind: 'workout' | 'rest'
  status: 'planned' | 'done' | 'skipped'
  session_id: string | null
  calendar_doc_id: string | null
  todo_doc_id: string | null
  reminder_doc_id: string | null
  created_at: string
  updated_at: string
}

export type SessionStatus = 'active' | 'paused' | 'completed' | 'abandoned'
export interface Session {
  id: string
  routine_id: string | null
  scheduled_id: string | null
  name: string
  status: SessionStatus
  started_at: string
  ended_at: string | null
  paused_at: string | null
  paused_seconds: number
  notes: string
  version: number
  created_at: string
  updated_at: string
}
export interface WorkoutSet {
  id: number | string
  client_id: string
  exercise_ref: string
  exercise_name: string
  exercise_position: number
  set_index: number
  set_type: SetType
  group_key: string | null
  parent_set_id: number | string | null
  reps: number | null
  weight_kg: number | null
  duration_s: number | null
  distance_m: number | null
  rpe: number | null
  rest_s: number | null
  completed: boolean
  completed_at: string | null
  substituted_from: string | null
  notes: string
  updated_at: string
}
export interface PreviousSession {
  session_id: string
  started_at: string
  sets: WorkoutSet[]
}
export interface SessionDetail extends Session {
  sets: WorkoutSet[]
  previous: PreviousSession[]
}

/** what the app keeps with the active session on Aureon (PUT /sessions/active/state) */
export interface ActiveState {
  /** when the running rest timer ends (ms since epoch), or null */
  rest_until: number | null
  rest_total: number
  /** routine position the person is on */
  cursor: number
  /** exercises added or swapped during this session (refs, in order) */
  extra: string[]
  /** half-typed inputs per exercise position, so a reload keeps them */
  draft: Record<string, { reps?: string; kg?: string; seconds?: string }>
  /** sets saved on the device but not yet confirmed by Aureon */
  pending: WorkoutSet[]
  /** exercises swapped during this session: position → { from, to } refs */
  swaps?: Record<string, { from: string; to: string }>
}

export type RecordKind = 'max_weight' | 'max_reps' | 'max_volume' | 'max_duration'
export interface PersonalRecord {
  exercise_ref: string
  exercise_name: string
  kind: RecordKind
  value: number
  reps: number | null
  weight_kg: number | null
  session_id: string
  set_id: number | string | null
  achieved_at: string
}

export interface Stats {
  sessions: number
  scheduled: number
  completed_scheduled: number
  weeks: { week_start: string; sessions: number; sets: number; volume_kg: number; minutes: number }[]
  muscles: { muscle: string; sets: number; volume_kg: number }[]
  streak_days: number
  rest_days: number
  last_workout_at: string | null
}

export type BodyKind =
  | 'bodyweight' | 'body_fat_pct' | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips'
  | 'arm_l' | 'arm_r' | 'forearm_l' | 'forearm_r' | 'thigh_l' | 'thigh_r' | 'calf_l' | 'calf_r'
export interface BodyMetric {
  id: number | string
  measured_at: string
  kind: BodyKind
  value: number
  unit: 'kg' | 'lb' | 'cm' | 'in' | 'pct'
  source: 'manual' | 'healthkit' | 'health_connect'
  note: string
  created_at: string
  updated_at: string
}

export type AiWorkflow = 'program_builder' | 'session_review' | 'weekly_review' | 'substitution' | 'progression' | 'voice_interpret'
export const AI_WORKFLOWS: AiWorkflow[] = ['program_builder', 'session_review', 'weekly_review', 'substitution', 'progression', 'voice_interpret']
export interface AiPreferences {
  enabled_globally: boolean
  consent_external_ai: boolean
  workflows: Record<AiWorkflow, boolean>
  budget: { spent_usd: number | string; limit_usd: number | string }
}
export interface AiInvocation {
  id: number | string
  workflow: AiWorkflow
  purpose: string
  model: string
  outcome?: string
  input_tokens: number
  output_tokens: number
  cost_usd: number | string
  latency_ms?: number
  data_categories?: string[]
  created_at?: string
}
export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}
