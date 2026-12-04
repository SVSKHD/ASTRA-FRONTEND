import { api, mockDelay, useMockAdapters } from '@/api/client'
import type { AureonApproval } from '@/types'

/**
 * Aureon approval engine (/v1/approvals). Decisions are admin-only and need
 * either the password or a fresh session stamp from POST /v1/approvals/reauth.
 */
export interface ApprovalsService {
  inbox(): Promise<AureonApproval[]>
  approve(id: string, auth: { password?: string }): Promise<void>
  deny(id: string, reason?: string): Promise<void>
  reauth(password: string): Promise<void>
}

const aureon: ApprovalsService = {
  inbox: async () => (await api.get<{ items: AureonApproval[] }>('/v1/approvals/inbox')).items,
  approve: (id, auth) => api.post<void>(`/v1/approvals/${id}/approve`, auth.password ? { password: auth.password } : {}),
  deny: (id, reason) => api.post<void>(`/v1/approvals/${id}/deny`, { reason }),
  reauth: (password) => api.post<void>('/v1/approvals/reauth', { password }),
}
const mock: ApprovalsService = {
  inbox: async () => [],
  approve: async () => void (await mockDelay(600)),
  deny: async () => void (await mockDelay(300)),
  reauth: async () => void (await mockDelay(600)),
}
export const approvalsService: ApprovalsService = useMockAdapters() ? mock : aureon
