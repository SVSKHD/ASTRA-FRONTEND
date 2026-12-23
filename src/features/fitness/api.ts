/**
 * Aureon's Fitness API (docs/fitness-api.md). Every call is the signed-in account's own data.
 * If this Aureon doesn't have the Fitness routes yet, `fitnessMissing` turns on and the app says
 * so; nothing is simulated. Writes carry a client_id so a retry never duplicates.
 */
import { reactive } from 'vue'
import { aureon, errorMessage, useMockAdapters } from '@/api/client'
import type {
  AiInvocation, AiPreferences, AiWorkflow, BodyMetric, Exercise, Page, PersonalRecord, PreviousSession, Program, Routine,
  Scheduled, Session, SessionDetail, Stats, WorkoutSet,
} from './types'

type Res = { data?: unknown; error?: unknown; response: Response }
type Untyped = {
  GET(path: string, init?: Record<string, unknown>): Promise<Res>
  POST(path: string, init?: Record<string, unknown>): Promise<Res>
  PUT(path: string, init?: Record<string, unknown>): Promise<Res>
  PATCH(path: string, init?: Record<string, unknown>): Promise<Res>
  DELETE(path: string, init?: Record<string, unknown>): Promise<Res>
}
const api = aureon as unknown as Untyped
const B = '/api/v1/fitness'

/** set when Aureon answers that the Fitness routes don't exist (an older server) */
export const fitnessServer = reactive({ missing: false })
export const NEEDS_FITNESS = 'Fitness needs the Aureon Fitness update, which isn’t on this server yet.'

export class FitnessError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
    public detail: Record<string, unknown> | null = null,
  ) {
    super(message)
  }
}
const FIXED: Record<string, string> = {
  stale_version: 'This changed on another device. The latest version is shown; try again.',
  active_session_exists: 'A workout is already in progress.',
  invalid_transition: 'That workout can’t do that now.',
  state_too_large: 'The workout state is too large to save.',
  not_found: 'That no longer exists.',
  fitness_ai_disabled: 'The Fitness AI is off on this Aureon server.',
  ai_paused: 'The AI is paused on the server.',
  consent_required: 'Turn on “Allow sending fitness data to the AI” first.',
  workflow_disabled: 'This AI workflow is switched off.',
  budget_exceeded: 'The Fitness AI budget is used up (or not set), so nothing was sent.',
  rate_limited: 'Too many requests right now. Wait a moment and try again.',
  invalid_model_output: 'The AI answered in a form Aureon couldn’t check, so nothing was used.',
}
const routeMissing = (r: Res) => (r.response.status === 404 && (r.error as { detail?: unknown })?.detail === 'Not Found') || r.response.status === 405

async function call<T>(p: Promise<Res>): Promise<T> {
  let r: Res
  try {
    r = await p
  } catch (e) {
    throw new FitnessError((e as Error).message || 'Network error', 0, 'network')
  }
  if (routeMissing(r)) {
    fitnessServer.missing = true
    throw new FitnessError(NEEDS_FITNESS, r.response.status, 'needs_update')
  }
  if (r.response.status === 204) return null as T
  if (!r.response.ok || r.error !== undefined) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    const d = (r.error as { detail?: unknown })?.detail
    throw new FitnessError((code && FIXED[code]) || message, r.response.status, code ?? null, d && typeof d === 'object' ? (d as Record<string, unknown>) : null)
  }
  return r.data as T
}
const q = (o: Record<string, unknown>) => ({ params: { query: Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) } })
const enc = encodeURIComponent

export const fitnessAvailable = () => !useMockAdapters()

export const fitnessApi = {
  // exercises
  exercises: () => call<Page<Exercise>>(api.GET(`${B}/exercises`, q({ limit: 500 }))),
  createExercise: (body: Partial<Exercise> & { client_id: string }) => call<Exercise>(api.POST(`${B}/exercises`, { body })),
  updateExercise: (id: string, body: Partial<Exercise>) => call<Exercise>(api.PATCH(`${B}/exercises/${enc(id)}`, { body })),
  deleteExercise: (id: string) => call<null>(api.DELETE(`${B}/exercises/${enc(id)}`)),
  exerciseHistory: (ref: string, limit = 5) => call<{ items: PreviousSession[] }>(api.GET(`${B}/exercises/history`, q({ ref, limit }))),
  favorites: () => call<{ items: { ref: string; created_at: string }[] }>(api.GET(`${B}/favorites`)),
  addFavorite: (ref: string) => call<unknown>(api.PUT(`${B}/favorites/${enc(ref)}`)),
  removeFavorite: (ref: string) => call<unknown>(api.DELETE(`${B}/favorites/${enc(ref)}`)),
  // routines and programs
  routines: () => call<Page<Routine>>(api.GET(`${B}/routines`, q({ limit: 500 }))),
  createRoutine: (body: Partial<Routine> & { client_id: string }) => call<Routine>(api.POST(`${B}/routines`, { body })),
  updateRoutine: (id: string, body: Partial<Routine> & { version: number }) => call<Routine>(api.PATCH(`${B}/routines/${enc(id)}`, { body })),
  deleteRoutine: (id: string) => call<null>(api.DELETE(`${B}/routines/${enc(id)}`)),
  template: (kind: 'ppl' | 'upper_lower') => call<{ items: Routine[] }>(api.POST(`${B}/routines/templates/${kind}`)),
  programs: () => call<Page<Program>>(api.GET(`${B}/programs`, q({ limit: 100 }))),
  createProgram: (body: Partial<Program> & { client_id: string }) => call<Program>(api.POST(`${B}/programs`, { body })),
  updateProgram: (id: string, body: Partial<Program> & { version: number }) => call<Program>(api.PATCH(`${B}/programs/${enc(id)}`, { body })),
  deleteProgram: (id: string) => call<null>(api.DELETE(`${B}/programs/${enc(id)}`)),
  scheduleProgram: (id: string, from: string, weeks: number) => call<{ items: Scheduled[] }>(api.POST(`${B}/programs/${enc(id)}/schedule`, { body: { from, weeks } })),
  // calendar
  schedule: (from: string, to: string) => call<{ items: Scheduled[] }>(api.GET(`${B}/schedule`, q({ from, to }))),
  addScheduled: (body: Partial<Scheduled> & { client_id: string }) => call<Scheduled>(api.POST(`${B}/schedule`, { body })),
  updateScheduled: (id: string, body: Partial<Scheduled>) => call<Scheduled>(api.PATCH(`${B}/schedule/${enc(id)}`, { body })),
  deleteScheduled: (id: string) => call<null>(api.DELETE(`${B}/schedule/${enc(id)}`)),
  // sessions
  sessions: (o: { status?: string; from?: string; to?: string; limit?: number; offset?: number } = {}) => call<Page<Session>>(api.GET(`${B}/sessions`, q({ limit: 50, ...o }))),
  session: (id: string) => call<SessionDetail>(api.GET(`${B}/sessions/${enc(id)}`)),
  startSession: (body: { client_id: string; routine_id?: string | null; scheduled_id?: string | null; name?: string }) => call<Session>(api.POST(`${B}/sessions`, { body })),
  updateSession: (id: string, body: { version: number; name?: string; notes?: string; started_at?: string; ended_at?: string; action?: 'pause' | 'resume' | 'complete' | 'abandon' }) =>
    call<Session>(api.PATCH(`${B}/sessions/${enc(id)}`, { body })),
  deleteSession: (id: string) => call<null>(api.DELETE(`${B}/sessions/${enc(id)}`)),
  addSets: (id: string, sets: Partial<WorkoutSet>[]) => call<{ items: WorkoutSet[] } | WorkoutSet>(api.POST(`${B}/sessions/${enc(id)}/sets`, { body: { sets } })),
  updateSet: (id: string, setId: number | string, body: Partial<WorkoutSet>) => call<WorkoutSet>(api.PATCH(`${B}/sessions/${enc(id)}/sets/${enc(String(setId))}`, { body })),
  deleteSet: (id: string, setId: number | string) => call<null>(api.DELETE(`${B}/sessions/${enc(id)}/sets/${enc(String(setId))}`)),
  active: () => call<{ session: Session; sets: WorkoutSet[]; state: Record<string, unknown> | null; state_version: number } | null>(api.GET(`${B}/sessions/active`)),
  saveState: (body: { session_id: string; version: number; state: unknown; device_id: string }) =>
    call<{ version: number; state?: unknown }>(api.PUT(`${B}/sessions/active/state`, { body })),
  // progress
  records: (ref?: string) => call<{ items: PersonalRecord[] }>(api.GET(`${B}/records`, q({ ref }))),
  stats: (from: string, to: string) => call<Stats>(api.GET(`${B}/stats`, q({ from, to }))),
  body: (o: { kind?: string; from?: string; to?: string } = {}) => call<Page<BodyMetric>>(api.GET(`${B}/body`, q({ limit: 500, ...o }))),
  addBody: (body: Partial<BodyMetric> & { client_id: string }) => call<BodyMetric>(api.POST(`${B}/body`, { body })),
  updateBody: (id: number | string, body: Partial<BodyMetric>) => call<BodyMetric>(api.PATCH(`${B}/body/${enc(String(id))}`, { body })),
  deleteBody: (id: number | string) => call<null>(api.DELETE(`${B}/body/${enc(String(id))}`)),
  // privacy
  exportAll: () => call<unknown>(api.GET(`${B}/export`)),
  deleteAll: () => call<{ deleted: Record<string, number> }>(api.DELETE(`${B}/data`, { body: { confirm: 'delete all my fitness data' } })),
  // AI (optional; off until the person turns it on)
  aiPreferences: () => call<AiPreferences>(api.GET(`${B}/ai/preferences`)),
  setAiPreferences: (body: { consent_external_ai?: boolean; workflows?: Partial<Record<AiWorkflow, boolean>> }) => call<AiPreferences>(api.PUT(`${B}/ai/preferences`, { body })),
  ai: <T>(workflow: AiWorkflow, body: Record<string, unknown>) => call<{ result: T; invocation: AiInvocation }>(api.POST(`${B}/ai/${workflow}`, { body })),
  aiInvocations: (offset = 0) => call<Page<AiInvocation>>(api.GET(`${B}/ai/invocations`, q({ limit: 50, offset }))),
}
