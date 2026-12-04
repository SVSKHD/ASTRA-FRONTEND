import { createPinia, setActivePinia } from 'pinia'
import { __resetMockAuth } from '@/services/auth'
import { useAuth } from './auth'
import { useUi } from './ui'

describe('auth store (mock adapter)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    __resetMockAuth()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('asks for both fields', async () => {
    const a = useAuth()
    await a.signIn('')
    expect(a.err).toBe('Enter your email and password.')
    expect(a.ph).toBe('signin')
  })

  it('rejects "wrong", then locks after three failures', async () => {
    const a = useAuth()
    for (let i = 0; i < 2; i++) {
      const p = a.signIn('wrong')
      await vi.runAllTimersAsync()
      await p
      expect(a.ph).toBe('signin')
      expect(a.err).toMatch(/don’t match/)
    }
    const p = a.signIn('wrong')
    await vi.runAllTimersAsync()
    await p
    expect(a.ph).toBe('locked')
  })

  it('signs in, then expiry keeps dialogs open and re-auth returns to them', async () => {
    const a = useAuth()
    const ui = useUi()
    const p = a.signIn('anything')
    await vi.runAllTimersAsync()
    await p
    expect(a.ph).toBe(null)
    ui.open('note', { id: 'n1' })
    a.expire()
    expect(a.ph).toBe('expired')
    expect(a.hideShell).toBe(false)
    expect(ui.stack).toEqual(['note'])
    const q = a.signIn('anything')
    await vi.runAllTimersAsync()
    await q
    expect(a.ph).toBe(null)
    expect(ui.stack).toEqual(['note'])
  })

  it('signing out closes everything', async () => {
    const a = useAuth()
    const ui = useUi()
    ui.open('mail')
    const p = a.signOut()
    await vi.runAllTimersAsync()
    await p
    expect(a.ph).toBe('out')
    expect(ui.stack).toEqual([])
  })
})
