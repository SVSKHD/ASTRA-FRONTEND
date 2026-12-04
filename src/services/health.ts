import { api, mockDelay, useMockAdapters } from '@/api/client'

export type ConnState = 'connected' | 'syncing' | 'disconnected' | 'auth_required' | 'degraded' | 'failed'
export interface Readiness {
  ok: boolean
  checks: Record<string, { ok: boolean; detail?: string }>
}
export interface Integration {
  id: string
  ok: boolean
  detail?: string
}
export interface HealthService {
  ready(signal?: AbortSignal): Promise<Readiness>
  integrations(signal?: AbortSignal): Promise<Integration[]>
}
const aureon: HealthService = {
  ready: (signal) => api.get('/health/ready', { signal }),
  integrations: async (signal) => (await api.get<{ items: Integration[] }>('/v1/system/integrations', { signal })).items,
}
const mock: HealthService = {
  ready: async () => {
    await mockDelay(300)
    return { ok: true, checks: { postgres: { ok: true }, redis: { ok: true }, disk: { ok: true } } }
  },
  integrations: async () => [],
}
export const healthService: HealthService = useMockAdapters() ? mock : aureon
