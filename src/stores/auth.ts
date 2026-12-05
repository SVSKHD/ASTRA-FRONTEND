import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, abortSession, onUnauthorized, useMockAdapters } from '@/api/client'
import { authService } from '@/services/auth'
import { useUi } from './ui'
import type { SessionInfo, UserInfo } from '@/types'

/**
 * Sign-in phases. `null` = signed in.
 * signin/expired show the form; busy/ok animate the submit; locked = 429;
 * offline = server unreachable; recover = reset help; out = signed out.
 */
export type AuthPhase = null | 'signin' | 'busy' | 'ok' | 'locked' | 'offline' | 'recover' | 'out' | 'expired'

export const useAuth = defineStore('auth', () => {
  const ui = useUi()
  const startSignedIn = import.meta.env.VITE_START_SIGNED_IN === '1'

  const ph = ref<AuthPhase>(startSignedIn ? null : 'signin')
  /** form the busy/ok phases return to */
  const base = ref<'signin' | 'expired'>('signin')
  /** 'expired' while re-authenticating over an open workspace */
  const from = ref<'expired' | null>(null)
  // the prototype pre-filled a sample address; production starts blank
  const email = ref(useMockAdapters() ? 'owner@spasta.online' : '')
  /** which field has focus — the only thing Bubbles reacts to (never the password value) */
  const focus = ref<'email' | 'pw' | null>(null)
  const err = ref('')
  const hello = ref(!startSignedIn)
  const others = ref(false)
  const leaving = ref(false)
  /** when the workspace finished loading (drives the entrance animation) */
  const bootAt = ref(startSignedIn ? Date.now() - 1e4 : 0)
  /** set by the rollover prompt if it wanted to open during sign-in */
  const afterSignIn: (() => void)[] = []

  const user = ref<UserInfo>(useMockAdapters() ? { email: 'owner@spasta.online', role: 'admin', last: 'Today, 8:02am' } : { email: '', role: 'user', last: '' })
  const sessions = ref<SessionInfo[]>([])
  const isAdmin = computed(() => user.value.role === 'admin')
  const signedIn = computed(() => ph.value === null)
  /** The shell is hidden behind sign-in, except during re-auth after expiry. */
  const hideShell = computed(() => !!ph.value && ph.value !== 'expired' && from.value !== 'expired')

  function set(p: { ph?: AuthPhase; err?: string; focus?: 'email' | 'pw' | null; hello?: boolean; others?: boolean; from?: 'expired' | null }) {
    if (p.ph !== undefined) ph.value = p.ph
    if (p.err !== undefined) err.value = p.err
    if (p.focus !== undefined) focus.value = p.focus
    if (p.hello !== undefined) hello.value = p.hello
    if (p.others !== undefined) others.value = p.others
    if (p.from !== undefined) from.value = p.from
  }

  /** Submit the form. The password is passed straight to the service and not kept. */
  async function signIn(password: string) {
    if (ph.value === 'busy' || ph.value === 'ok') return
    if (!email.value.trim() || !password) {
      err.value = 'Enter your email and password.'
      return
    }
    const b = ph.value === 'expired' || from.value === 'expired' ? 'expired' : 'signin'
    base.value = b
    ph.value = 'busy'
    err.value = ''
    focus.value = null
    try {
      user.value = await authService.login(email.value.trim(), password)
    } catch (e) {
      const ae = e as ApiError
      if (ae.status === 429) ph.value = 'locked'
      else if (ae.status === 401 || ae.status === 400 || ae.status === 422) {
        ph.value = b
        err.value = 'That email and password don’t match.'
      } else if (ae.status === 403) {
        ph.value = b
        err.value = ae.message || 'Aureon refused this sign-in.'
      }
      else ph.value = 'offline'
      return
    }
    ph.value = 'ok'
    setTimeout(() => {
      leaving.value = true
      setTimeout(() => {
        const exp = b === 'expired'
        ph.value = null
        leaving.value = false
        hello.value = false
        from.value = null
        base.value = 'signin'
        if (!exp) bootAt.value = Date.now()
        if (exp) ui.toast('Signed in again · everything is where you left it', 'verified_user')
        else {
          ui.toast('Welcome back · loading your workspace', 'waving_hand')
          afterSignIn.splice(0).forEach((fn) => setTimeout(fn, 3600))
        }
      }, 600)
    }, 1200)
  }

  /** Sign out this device (or every device). Clears dialogs and the voice session. */
  async function signOut(all = false) {
    ui.closeAll()
    try {
      if (all) await authService.revokeAll()
      await authService.logout()
    } catch {
      /* signing out locally regardless */
    }
    if (all) sessions.value = sessions.value.filter((s) => s.cur)
    // cancel everything still in flight for this session (polls, loads)
    abortSession()
    ph.value = 'out'
    err.value = ''
    focus.value = null
    from.value = null
    leaving.value = false
    others.value = false
  }

  /** Session expired (401): sign-in appears over the workspace; dialogs and drafts stay open. */
  function expire() {
    ui.closeMenu()
    ph.value = 'expired'
    from.value = 'expired'
    err.value = ''
    focus.value = null
  }
  onUnauthorized(() => {
    if (ph.value === null) expire()
  })

  /**
   * Aureon mode: on page load, ask GET /api/auth/me whether the cookie session is
   * still valid and skip the sign-in screen if so. A network failure shows the
   * "Can't reach Aureon" screen rather than signing out.
   */
  const restoring = ref(false)
  async function restore() {
    if (useMockAdapters() || startSignedIn) return
    restoring.value = true
    // Bubbles shows "Checking with Aureon…" while the cookie session is checked
    ph.value = 'busy'
    base.value = 'signin'
    try {
      const u = await authService.me()
      if (!u) ph.value = 'signin'
      else {
        user.value = u
        ph.value = null
        hello.value = false
        bootAt.value = Date.now()
        afterSignIn.splice(0).forEach((fn) => setTimeout(fn, 1200))
      }
    } catch {
      ph.value = 'offline'
    } finally {
      restoring.value = false
    }
  }

  async function loadSessions() {
    sessions.value = await authService.sessions()
  }
  async function revokeSession(id: string) {
    await authService.revokeSession(id)
    sessions.value = sessions.value.filter((s) => s.id !== id)
  }

  /** Run fn after the next successful sign-in (or now if already signed in). */
  function whenSignedIn(fn: () => void) {
    if (ph.value === null) fn()
    else afterSignIn.push(fn)
  }

  return {
    ph, base, from, email, focus, err, hello, others, leaving, bootAt, user, sessions, isAdmin, signedIn, hideShell,
    set, signIn, signOut, expire, restore, restoring, loadSessions, revokeSession, whenSignedIn,
  }
})
