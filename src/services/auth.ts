import { aureon, must, mockDelay, setCsrf, useMockAdapters, ApiError, type Schemas } from '@/api/client'
import { seedSessions } from '@/data/seed'
import type { SessionInfo, UserInfo } from '@/types'

type AureonUser = Schemas['UserOut']
type AureonSession = Schemas['app__schemas__auth__SessionOut']

export interface AuthService {
  login(email: string, password: string): Promise<UserInfo>
  logout(): Promise<void>
  me(): Promise<UserInfo | null>
  sessions(): Promise<SessionInfo[]>
  revokeSession(id: string): Promise<void>
  revokeAll(): Promise<number>
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '—')
const toUser = (u: AureonUser): UserInfo => ({ id: u.id, email: u.email, role: u.role === 'admin' ? 'admin' : 'user', last: fmt(u.last_login_at ?? null) })
const uaIcon = (ua: string) => (/iphone|android|mobile/i.test(ua) ? 'smartphone' : /windows/i.test(ua) ? 'desktop_windows' : 'laptop_mac')
const uaLabel = (ua: string) => {
  const b = /firefox/i.test(ua) ? 'Firefox' : /edg/i.test(ua) ? 'Edge' : /chrome/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'Browser'
  const o = /iphone/i.test(ua) ? 'iPhone' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'macOS' : /linux/i.test(ua) ? 'Linux' : ''
  return o ? `${b} on ${o}` : b
}

const aureonAuth: AuthService = {
  async login(email, password) {
    const r = must(await aureon.POST('/api/auth/login', { body: { email, password } }))
    setCsrf(r.csrf_token)
    return toUser(r.user)
  },
  async logout() {
    must(await aureon.POST('/api/auth/logout'))
    setCsrf(null)
  },
  /** Current session, or null when signed out. Network failures throw (they are not a sign-out). */
  async me() {
    const r = await aureon.GET('/api/auth/me')
    if (r.response.status === 401) return null
    return toUser(must(r))
  },
  async sessions() {
    const list = must(await aureon.GET('/api/auth/sessions'))
    return list.map((s) => ({
      id: s.id, ua: uaLabel(s.user_agent || ''), i: uaIcon(s.user_agent || ''), ip: s.ip || 'Unknown IP',
      created: fmt(s.created_at), exp: 'Expires ' + fmt(s.expires_at), cur: s.current,
    }))
  },
  async revokeSession(id) {
    must(await aureon.DELETE('/api/auth/sessions/{session_id}', { params: { path: { session_id: id } } }))
  },
  async revokeAll() {
    return must(await aureon.POST('/api/auth/sessions/revoke-all')).revoked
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

export const authService: AuthService = useMockAdapters() ? mock : aureonAuth
/** Exposed for tests. */
export const __resetMockAuth = () => {
  mockFails = 0
  mockSessions = seedSessions()
}
