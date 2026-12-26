/** Course shapes (docs/learning-api.md, "Courses"), as Aureon returns them. */
import type { Level } from '../types'

export type CourseLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert'
export type CourseStatus = 'draft' | 'building' | 'published' | 'archived'
export type LessonStatus = 'planned' | 'generating' | 'generated' | 'validated' | 'failed' | 'removed'
export type CheckStatus = 'passed' | 'needs_run' | 'not_runnable' | 'failed'

export interface Tech {
  id: string
  name: string
  category: string
  run: 'javascript' | 'typescript' | 'none'
  docs: string | null
  custom?: boolean
}
export interface Catalog {
  categories: Record<string, string>
  levels: CourseLevel[]
  technologies: Tech[]
  courses: Record<string, { id: string; title: string; level: CourseLevel; status: CourseStatus }[]>
}
export interface Availability {
  lessons: number
  published: number
  planned: number
  generating: number
  generated: number
  validated: number
  failed: number
  state: 'full' | 'partial' | 'none'
}
export interface PlanLesson {
  concept_id: string
  title: string
  summary: string
}
export interface PlanModule {
  key: string
  title: string
  kind: 'core' | 'practice'
  lessons: PlanLesson[]
}
export interface Plan {
  title: string
  technology: string
  technology_name: string
  category: string
  level: CourseLevel
  objective: string
  language: string
  prerequisites: string[]
  modules: PlanModule[]
  sources: { title: string; url: string }[]
  _diff?: { added: string[]; dropped: string[]; kept: number }
}
export interface Review {
  duplicates?: { courses: { id: string; title: string; why: string }[]; concepts: { concept_id: string; course: string; why: string }[] }
  prerequisites?: { text: string; course_id: string | null; course: string | null }[]
  sources?: { title: string; url: string }[]
}
export interface CourseSummary {
  id: string
  technology: string
  technology_name: string
  category: string
  level: CourseLevel
  title: string
  objective: string
  language: string
  run: 'javascript' | 'typescript' | 'none'
  status: CourseStatus
  /** custom: built on request; pack: a prebuilt course */
  source: 'custom' | 'pack'
  pack_id: string | null
  pack_version: string | null
  /** a newer version of the pack, if one shipped */
  pack_update: string | null
  /** measured over the studiable lessons (list only) */
  progress?: { lessons: number; practised: number; mastered: number }
  version: number
  request: string
  review: Review
  last_concept: string | null
  published_at: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
  availability: Availability
}
export interface Check {
  status: CheckStatus
  detail: string
  corrected_from?: string
}
export interface LessonRow {
  id: string
  concept_id: string
  module_key: string
  position: number
  title: string
  summary: string
  status: LessonStatus
  published: boolean
  error: string | null
  version: number
  updated_at: string
  checks: Record<string, Check>
  progress?: { level: Level; evidence: number }
}
export interface Course extends CourseSummary {
  plan: Plan
  pending_plan: Plan | null
  lessons: LessonRow[]
}
export type ExerciseKind = 'predict_output' | 'fill_missing' | 'fix_bug' | 'write_from_memory' | 'concept_check' | 'concept_compare'
export interface Exercise {
  id: string
  kind: ExerciseKind
  prompt: string
  language: string
  code: string
  solution: string
  answer: string
  options: string[]
  correct: number | null
  tests: string[]
  explanation: string
  compare_language: string
  compare_code: string
}
export interface LessonContent {
  explanation: string
  syntax: string
  example: string
  example_language: string
  visual: { kind: 'trace' | 'parts' | 'none'; title?: string; steps: { line: number; note: string }[]; parts: { id: string; label: string; explain: string }[] }
  mistakes: string[]
  memory: string
  docs: { title: string; url: string }[]
  exercises: Exercise[]
  flashcards: { front: string; back: string }[]
}
export interface Extra {
  kind: 'explanation' | 'example'
  title: string
  text: string
  code: string
  language: string
  ask: string
  checked: boolean
}
export interface CourseLesson extends LessonRow {
  content: LessonContent | null
  extras: Extra[]
}
export interface JobStep {
  key: string
  label: string
  status: 'running' | 'done' | 'failed'
  detail: string
  at: string
  ai?: { provider: string; model: string; calls?: number; input_tokens: number | null; output_tokens: number | null; cost_usd: number | null; duration_ms: number }
}
export interface CourseJob {
  id: string
  course_id: string | null
  kind: 'plan' | 'revise' | 'lessons' | 'more'
  status: 'running' | 'needs_approval' | 'done' | 'failed' | 'cancelled'
  cancel_requested?: boolean
  request: string
  steps: JobStep[]
  error: string | null
  created_at: string
  updated_at: string
}
export interface RunResult {
  output?: string
  error?: string
  solution_passed?: boolean
  buggy_failed?: boolean
  detail?: string
}
export interface PlanEdit {
  modules?: { key: string; lessons?: string[] }[]
  rename?: { module?: string; concept_id?: string; title: string }[]
  remove?: string[]
  add_lesson?: { module: string; title: string; summary?: string }
  add_module?: { title: string; kind: 'core' | 'practice'; lessons: string[] }
  title?: string
  level?: CourseLevel
}
export interface LearningPath {
  id: string
  title: string
  course_ids: string[]
  archived_at: string | null
  updated_at: string
}

/** A prebuilt course: checked and executed when it was built, studiable at once without AI. */
export interface Pack {
  id: string
  version: string
  title: string
  summary: string
  technology: string
  technology_name: string
  category: string
  level: CourseLevel
  language: string
  prerequisites: string[]
  modules: number
  lessons: number
  exercises: number
  /** exercises this app can grade */
  graded_here: number
  /** written code is run and graded in the app's sandbox */
  runs_here: boolean
  /** its code was executed when the pack was built */
  executed: boolean
  syllabus: { key: string; title: string; lessons: string[] }[]
  course_id: string | null
  archived: boolean
  update: string | null
}
