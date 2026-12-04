import { api, mockDelay, setCsrf, useMockAdapters, ApiError } from '@/api/client'
import { seedSessions } from '@/data/seed'
import type { SessionInfo, UserInfo } from '@/types'

/** Aureon: POST /auth/login → {user, csrf_token, expires_at}; 401 generic; 429 Retry-After. */
interface AureonUser {
  id: string
  email: string
  role: 'admin' | 'user'
  last_login_at: string | null
}
interface AureonSession {
  id: string
  created_at: string
  expires_at: string
  ip: string | null
  user_agent: string | null
  current: boolean
}

export interface AuthService {
  login(email: string, password: string): Promise<UserInfo>
  logout(): Promise<void>
  me(): Promise<UserInfo | null>
  sessions(): Promise<SessionInfo[]>
  revokeSession(id: string): Promise<void>
  revokeAll(): Promise<number>
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '—')
const toUser = (u: AureonUser): UserInfo => ({ email: u.email, role: u.role, last: fmt(u.last_login_at) })
const uaIcon = (ua: string) => (/iphone|android|mobile/i.test(ua) ? 'smartphone' : /windows/i.test(ua) ? 'desktop_windows' : 'laptop_mac')
const uaLabel = (ua: string) => {
  const b = /firefox/i.test(ua) ? 'Firefox' : /edg/i.test(ua) ? 'Edge' : /chrome/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'Browser'
  const o = /iphone/i.test(ua) ? 'iPhone' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'macOS' : /linux/i.test(ua) ? 'Linux' : ''
  return o ? `${b} on ${o}` : b
}

const aureon: AuthService = {
  async login(email, password) {
    const r = await api.post<{ user: AureonUser; csrf_token: string }>('/auth/login', { email, password })
    setCsrf(r.csrf_token)
    return toUser(r.user)
  },
  async logout() {
    await api.post('/auth/logout')
    setCsrf(null)
  },
  async me() {
    try {
      return toUser(await api.get<AureonUser>('/auth/me'))
    } catch (e) {
      if ((e as ApiError).status === 401) return null
      throw e
    }
  },
  async sessions() {
    const list = await api.get<AureonSession[]>('/auth/sessions')
    return list.map((s) => ({
      id: s.id, ua: uaLabel(s.user_agent || ''), i: uaIcon(s.user_agent || ''), ip: s.ip || 'Unknown IP',
      created: fmt(s.created_at), exp: 'Expires ' + fmt(s.expires_at), cur: s.current,
    }))
  },
  async revokeSession(id) {
    await api.del(`/auth/sessions/${encodeURIComponent(id)}`)
  },
  async revokeAll() {
    return (await api.post<{ revoked: number }>('/auth/sessions/revoke-all')).revoked
  },
}

/**
 * Prototype behaviour: any password works, "wrong" fails, three failures lock
 * (Aureon answers 429 with Retry-After). The password is never stored or logged.
 */
let mockFails = 0
let mockSessions = seedSessions()
const mock: AuthService = {
  async login(email, password) {
    await mockDelay(1100)
    if (password.trim().toLowerCase() === 'wrong') {
      mockFails++
      if (mockFails >= 3) throw new ApiError(429, 'Too many attempts', 'rate_limited', 300)
      throw new ApiError(401, 'That email and password don’t match.')
    }
    mockFails = 0
    return { email, role: 'admin', last: 'Today, 8:02am' }
  },
  async logout() {
    await mockDelay(150)
  },
  async me() {
    return null
  },
  async sessions() {
    await mockDelay(200)
    return mockSessions
  },
  async revokeSession(id) {
    await mockDelay(250)
    mockSessions = mockSessions.filter((s) => s.id !== id)
  },
  async revokeAll() {
    await mockDelay(300)
    const n = mockSessions.filter((s) => !s.cur).length
    mockSessions = mockSessions.filter((s) => s.cur)
    return n
  },
}

export const authService: AuthService = useMockAdapters() ? mock : aureon
/** Exposed for tests. */
export const __resetMockAuth = () => {
  mockFails = 0
  mockSessions = seedSessions()
}
