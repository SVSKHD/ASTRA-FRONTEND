import { api, mockDelay, useMockAdapters } from '@/api/client'

/** Aureon runtime settings + secrets (/v1/settings). Values come back masked; reveal is re-auth gated and rate limited. */
export interface SettingsService {
  put(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
  reveal(key: string): Promise<string>
  test(key: string): Promise<{ ok: boolean; detail?: string }>
  reload(): Promise<void>
}
const aureon: SettingsService = {
  put: (k, value) => api.put<void>(`/v1/settings/${encodeURIComponent(k)}`, { value }),
  remove: (k) => api.del<void>(`/v1/settings/${encodeURIComponent(k)}`),
  reveal: async (k) => (await api.post<{ value: string }>(`/v1/settings/${encodeURIComponent(k)}/reveal`)).value,
  test: (k) => api.post(`/v1/settings/${encodeURIComponent(k)}/test`),
  reload: () => api.post<void>('/v1/settings/reload'),
}
const mock: SettingsService = {
  put: async () => void (await mockDelay(500)),
  remove: async () => void (await mockDelay(300)),
  reveal: async () => {
    await mockDelay(500)
    return 'sk-sample-••••-not-a-real-key'
  },
  test: async () => {
    await mockDelay(900)
    return { ok: true }
  },
  reload: async () => void (await mockDelay(400)),
}
export const settingsService: SettingsService = useMockAdapters() ? mock : aureon
