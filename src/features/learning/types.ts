/** Learning Studio shapes (docs/learning-api.md). Every number comes from Aureon's evidence rows. */

export type Skill = 'understanding' | 'recall' | 'application' | 'debugging' | 'problem_solving' | 'retention'
export type Level = 'new' | 'learning' | 'practising' | 'proficient' | 'mastered'
export type Mode = 'mentor' | 'practice' | 'exam'
export type Verifier = 'tests' | 'exact' | 'ai' | 'self'
export type Activity =
  | 'concept_check' | 'predict_output' | 'concept_compare' | 'teach_back'
  | 'flashcard' | 'reverse_card' | 'fill_missing' | 'write_from_memory' | 'code_completion'
  | 'learn_by_doing' | 'build' | 'speed'
  | 'fix_bug' | 'code_detective' | 'incident'
  | 'challenge' | 'system_design' | 'reverse_engineering' | 'mock_interview'

export type IndicatorKey =
  | 'understanding' | 'syntax_retention' | 'memory_strength' | 'coding_accuracy' | 'problem_solving'
  | 'debugging' | 'exam_readiness' | 'mastery' | 'weekly_improvement' | 'revision_performance'

/** One dashboard gauge: a 0..1 value (or a −1..1 change for weekly_improvement), null with no evidence. */
export interface Indicator {
  key: IndicatorKey
  value: number | null
  n: number
  basis: string
}

export interface Evidence {
  id: string
  concept: string
  pack: string
  pack_version: string
  item_id: string
  activity: Activity
  skill: Skill | null
  mode: Mode
  outcome: 'pass' | 'partial' | 'fail'
  score: number
  attempt: number
  hints_used: number
  solution_shown: boolean
  verified_by: Verifier
  duration_ms: number | null
  detail: Record<string, unknown>
  credit: number
  why: string
  created_at: string
}

export interface ConceptState {
  concept: string
  pack: string
  level: Level
  skills: Record<Skill, { value: number | null; n: number }>
  missing: string[]
  evidence: number
  last_at: string | null
}

export interface Progress {
  computed_at: string
  indicators: Indicator[]
  packs: Record<string, Partial<Record<Exclude<Level, 'new'>, number>>>
  recent: Evidence[]
  cards_due: number
  cards_total: number
}

export interface Preferences {
  intervals: number[]
  ai_enabled: boolean
  ai_enabled_at: string | null
  mentor_language: 'en' | 'te'
  voice: Partial<Record<'en' | 'te', string>>
  revision_suggestions: 'off' | 'ask'
  updated_at: string | null
}

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

export const LEVEL_LABEL: Record<Level, string> = { new: 'Not started', learning: 'Learning', practising: 'Practising', proficient: 'Proficient', mastered: 'Mastered' }
export const SKILL_LABEL: Record<Skill, string> = {
  understanding: 'Understanding', recall: 'Syntax recall', application: 'Applying it', debugging: 'Debugging', problem_solving: 'Problem solving', retention: 'Long-term retention',
}
export const ACTIVITY_LABEL: Record<Activity, string> = {
  concept_check: 'Concept check', predict_output: 'Predict the output', concept_compare: 'Concept comparison', teach_back: 'Teach the AI',
  flashcard: 'Flashcard', reverse_card: 'Reverse flashcard', fill_missing: 'Fill in the missing code', write_from_memory: 'Write from memory', code_completion: 'Code completion',
  learn_by_doing: 'Learn by doing', build: 'Build from scratch', speed: 'Speed challenge',
  fix_bug: 'Fix the bug', code_detective: 'Code detective', incident: 'Production incident',
  challenge: 'Real-world challenge', system_design: 'System design', reverse_engineering: 'Reverse engineering', mock_interview: 'Mock interview',
}

/** What the app sends for one checked answer (Aureon decides the skill and the credit). */
export interface EvidenceIn {
  client_id: string
  concept: string
  pack_version: string
  item_id: string
  activity: Activity
  mode: Mode
  outcome: 'pass' | 'partial' | 'fail'
  score: number
  attempt?: number
  hints_used?: number
  solution_shown?: boolean
  verified_by: Exclude<Verifier, 'self'>
  duration_ms?: number | null
  detail?: Record<string, unknown>
}
