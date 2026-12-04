import { aureon, mockDelay, useMockAdapters } from '@/api/client'

export type ConnState = 'connected' | 'syncing' | 'disconnected' | 'auth_required' | 'degraded' | 'failed'

/** GET /api/health/ready — the schema types it as a free-form object. */
export interface Readiness {
  status?: string
  checks?: Record<string, { ok?: boolean; latency_ms?: number; detail?: string }>
}
/** GET /api/v1/system/integrations (admin). */
export interface Integrations {
  generated_at?: string
  ok?: boolean
  problems?: string[]
  integrations?: Record<string, { status?: string; error?: string; configured?: boolean } & Record<string, unknown>>
}

export interface HealthService {
  /** null when the backend didn't answer */
  ready(signal?: AbortSignal): Promise<Readiness | null>
  /** null for non-admins or when unavailable */
  integrations(signal?: AbortSignal): Promise<Integrations | null>
}

const live: HealthService = {
  async ready(signal) {
    try {
      const r = await aureon.GET('/api/health/ready', { signal })
      // 503 still carries the per-check body
      return (r.data ?? r.error ?? null) as Readiness | null
    } catch {
      return null
    }
  },
  async integrations(signal) {
    try {
      const r = await aureon.GET('/api/v1/system/integrations', { signal })
      return r.response.ok ? (r.data as Integrations) : null
    } catch {
      return null
    }
  },
}
const mock: HealthService = {
  ready: async () => {
    await mockDelay(300)
    return { status: 'ok', checks: { postgres: { ok: true }, redis: { ok: true }, disk: { ok: true } } }
  },
  integrations: async () => null,
}
export const healthService: HealthService = useMockAdapters() ? mock : live

/** An integration section's status → connection state. */
export function sectionState(sec: { status?: string; error?: string; configured?: boolean } | undefined): ConnState | null {
  if (!sec) return null
  if (sec.error) return 'failed'
  if (sec.configured === false || sec.status === 'not_configured' || sec.status === 'disabled') return 'disconnected'
  if (sec.status === 'ok') return 'connected'
  if (sec.status === 'degraded') return 'degraded'
  if (sec.status === 'down') return 'failed'
  return null
}
