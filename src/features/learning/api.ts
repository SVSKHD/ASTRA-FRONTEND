/**
 * Aureon's Learning API (docs/learning-api.md). Every call is the signed-in account's own data and
 * is logged as one activity entry (activity.ts) so the orb and its panel show what really ran.
 * If this Aureon doesn't have the Learning routes yet, `learningServer.missing` turns on and the
 * app says so; nothing is simulated. Writes carry a client_id so a retry never duplicates.
 */
import { reactive } from 'vue'
import { aureon, errorMessage, useMockAdapters } from '@/api/client'
import { track } from './activity'
import type { ConceptState, Evidence, Page, Preferences, Progress } from './types'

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
}
