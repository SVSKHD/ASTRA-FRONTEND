/**
 * Aureon's Learning API (docs/learning-api.md). Every call is the signed-in account's own data and
 * is logged as one activity entry (activity.ts) so the orb and its panel show what really ran.
 * If this Aureon doesn't have the Learning routes yet, `learningServer.missing` turns on and the
 * app says so; nothing is simulated. Writes carry a client_id so a retry never duplicates.
 */
import { reactive } from 'vue'
import { aureon, errorMessage, useMockAdapters } from '@/api/client'
import { track } from './activity'
import type { ConceptState, Evidence, EvidenceIn, Page, Preferences, Progress } from './types'
import type { Catalog, Course, CourseJob, CourseLesson, CourseSummary, LearningPath, Pack, PlanEdit, RunResult } from './courses/types'

type Res = { data?: unknown; error?: unknown; response: Response }
type Untyped = {
  GET(path: string, init?: Record<string, unknown>): Promise<Res>
  POST(path: string, init?: Record<string, unknown>): Promise<Res>
  PUT(path: string, init?: Record<string, unknown>): Promise<Res>
  PATCH(path: string, init?: Record<string, unknown>): Promise<Res>
  DELETE(path: string, init?: Record<string, unknown>): Promise<Res>
}
const api = aureon as unknown as Untyped
const B = '/api/v1/learning'

export const learningServer = reactive({ missing: false })
export const NEEDS_LEARNING = 'Learning needs the Aureon Learning update, which isn’t on this server yet.'

export class LearningError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
  ) {
    super(message)
  }
}
const FIXED: Record<string, string> = {
  not_found: 'That no longer exists.',
  bad_day: 'This device’s date looks wrong, so the review wasn’t scheduled.',
  rate_limited: 'Too many requests right now. Wait a moment and try again.',
}
const routeMissing = (r: Res) => (r.response.status === 404 && (r.error as { detail?: unknown })?.detail === 'Not Found') || r.response.status === 405

async function call<T>(p: Promise<Res>): Promise<T> {
  let r: Res
  try {
    r = await p
  } catch (e) {
    throw new LearningError((e as Error).message || 'Network error', 0, 'network')
  }
  if (routeMissing(r)) {
    learningServer.missing = true
    throw new LearningError(NEEDS_LEARNING, r.response.status, 'needs_update')
  }
  if (r.response.status === 204) return null as T
  if (!r.response.ok || r.error !== undefined) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    throw new LearningError((code && FIXED[code]) || message, r.response.status, code ?? null)
  }
  return r.data as T
}
const q = (o: Record<string, unknown>) => ({ params: { query: Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) } })
const enc = encodeURIComponent

/** a client id Aureon accepts (8–64 of [A-Za-z0-9_-]) */
export const clientId = (p: string) => `${p}-${(globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9]/g, '').slice(0, 24)}`

export const learningAvailable = () => !useMockAdapters()

const DET = 'Computed by Aureon from your recorded answers (no AI)'
const STORE = 'Stored on Aureon (no AI)'
const AI = { ai: true as const }

export const learningApi = {
  progress: () => track('Load your progress', DET, () => call<Progress>(api.GET(`${B}/progress`))),
  concepts: (pack?: string) => track('Load concept levels', DET, () => call<ConceptState[]>(api.GET(`${B}/concepts`, q({ pack })))),
  concept: (concept: string) => track('Load a concept’s evidence', DET, () => call<ConceptState & { history: Evidence[] }>(api.GET(`${B}/concepts/${enc(concept)}`))),
  evidence: (o: { concept?: string; limit?: number; offset?: number } = {}) =>
    track('Load learning history', 'Your recorded answers, newest first (no AI)', () => call<Page<Evidence>>(api.GET(`${B}/evidence`, q({ limit: 50, ...o })))),
  preferences: () => call<Preferences>(api.GET(`${B}/preferences`)),
  setPreferences: (body: Partial<Pick<Preferences, 'intervals' | 'ai_enabled' | 'mentor_language' | 'voice' | 'revision_suggestions'>>) =>
    track('Save learning settings', 'Your settings, stored on Aureon', () => call<Preferences>(api.PUT(`${B}/preferences`, { body }))),
  exportAll: () => track('Export learning data', 'A copy of everything Learning stores for you', () => call<unknown>(api.GET(`${B}/export`))),
  deleteAll: () =>
    track('Delete learning data', 'You asked to delete everything', () => call<{ deleted: Record<string, number> }>(api.DELETE(`${B}/data`, { body: { confirm: 'delete my learning data' } }))),
  addEvidence: (body: EvidenceIn) =>
    track('Record your answer', 'Checked here, stored on Aureon; mastery is recomputed there (no AI)', () => call<unknown>(api.POST(`${B}/evidence`, { body }))),
  addCard: (body: { client_id: string; concept: string; kind: string; front: string; back: string; source: 'lesson'; source_ref?: string; on: string }) =>
    track('Add a Memory Lab card', STORE, () => call<unknown>(api.POST(`${B}/cards`, { body }))),
}

/** Courses (docs/learning-api.md, "Courses"): AI routes return a job the app follows. */
export const coursesApi = {
  catalog: () => track('Load the course catalogue', 'Categories and technologies (no AI)', () => call<Catalog>(api.GET(`${B}/catalog`))),
  list: (archived = false) => track('Load your courses', STORE, () => call<CourseSummary[]>(api.GET(`${B}/courses`, q({ archived: archived || null })))),
  get: (id: string) => call<Course>(api.GET(`${B}/courses/${enc(id)}`)),
  job: (id: string) => call<CourseJob>(api.GET(`${B}/courses/jobs/${enc(id)}`)),
  jobs: (courseId: string) => call<CourseJob[]>(api.GET(`${B}/courses/jobs`, q({ course_id: courseId }))),
  plan: (body: { request: string; level?: string | null; client_id: string; voice: boolean }) =>
    track('Design a syllabus', 'You asked for a new course', () => call<CourseJob>(api.POST(`${B}/courses/plan`, { body })), AI),
  edit: (id: string, body: PlanEdit) => track('Change the syllabus', 'Your edit, checked on Aureon (no AI)', () => call<Course>(api.PATCH(`${B}/courses/${enc(id)}/plan`, { body }))),
  approve: (id: string) => track('Approve the syllabus', 'You approved it: the first module is written', () => call<CourseJob>(api.POST(`${B}/courses/${enc(id)}/approve`)), AI),
  generate: (id: string, body: { module?: string; concepts?: string[] }) =>
    track('Write lessons', 'You asked for the next lessons', () => call<CourseJob>(api.POST(`${B}/courses/${enc(id)}/generate`, { body })), AI),
  revise: (id: string, request: string) => track('Revise the syllabus', 'You asked to update the course', () => call<CourseJob>(api.POST(`${B}/courses/${enc(id)}/revise`, { body: { request } })), AI),
  revision: (id: string, accept: boolean) => track(accept ? 'Accept the revision' : 'Reject the revision', STORE, () => call<Course>(api.POST(`${B}/courses/${enc(id)}/revision`, { body: { accept } }))),
  publish: (id: string, concepts?: string[]) => track('Publish lessons', 'You approved the validated lessons', () => call<Course>(api.POST(`${B}/courses/${enc(id)}/publish`, { body: concepts ? { concepts } : {} }))),
  position: (id: string, concept_id: string) => call<unknown>(api.POST(`${B}/courses/${enc(id)}/position`, { body: { concept_id } })),
  archive: (id: string, archived: boolean) => track(archived ? 'Archive a course' : 'Restore a course', STORE, () => call<Course>(api.POST(`${B}/courses/${enc(id)}/archive`, { body: { archived } }))),
  remove: (id: string) => track('Delete a course', 'You asked to delete it', () => call<null>(api.DELETE(`${B}/courses/${enc(id)}`))),
  lesson: (id: string, lid: string) => call<CourseLesson>(api.GET(`${B}/courses/${enc(id)}/lessons/${enc(lid)}`)),
  checks: (id: string, lid: string, results: Record<string, RunResult>) =>
    track('Record the sandbox results', 'The lesson’s code ran in the sandbox here; Aureon decides what passed (no AI)', () => call<CourseLesson>(api.POST(`${B}/courses/${enc(id)}/lessons/${enc(lid)}/checks`, { body: { results } }))),
  more: (id: string, lid: string, ask: string) =>
    track('Ask for more on a lesson', 'You asked for more explanation or examples', () => call<CourseJob>(api.POST(`${B}/courses/${enc(id)}/lessons/${enc(lid)}/more`, { body: { ask } })), AI),
  packs: () => track('Load the available courses', 'Prebuilt, checked courses (no AI)', () => call<Pack[]>(api.GET(`${B}/packs`))),
  enroll: (id: string) => track('Start a course', 'A prebuilt course is added to yours: ready at once, no AI', () => call<Course>(api.POST(`${B}/packs/${enc(id)}/enroll`))),
  packUpdate: (id: string) => track('Update a course', 'Its newest prebuilt version; your progress is kept (no AI)', () => call<Course>(api.POST(`${B}/courses/${enc(id)}/pack-update`))),
  cancelJob: (id: string) => track('Stop writing lessons', 'You asked to stop; the part being written is kept', () => call<CourseJob>(api.POST(`${B}/courses/jobs/${enc(id)}/cancel`))),
  paths: () => call<LearningPath[]>(api.GET(`${B}/paths`)),
  savePath: (body: { title: string; course_ids: string[] }, id?: string) =>
    track('Save a learning path', STORE, () => call<LearningPath>(id ? api.PUT(`${B}/paths/${enc(id)}`, { body }) : api.POST(`${B}/paths`, { body }))),
  removePath: (id: string) => track('Delete a learning path', STORE, () => call<null>(api.DELETE(`${B}/paths/${enc(id)}`))),
}
