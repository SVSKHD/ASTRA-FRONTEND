import { describe, expect, it } from 'vitest'
import {
  checkClient,
  checkKey,
  errorText,
  keyState,
  scopeLabel,
  type MusicKey,
} from '@/control/musicKeys'

const NOW = Date.parse('2026-12-18T12:00:00Z')
const key = (over: Partial<MusicKey> = {}): MusicKey => ({
  id: 'k1',
  client_id: 'c1',
  name: 'aquakart-music',
  prefix: 'amk_abcd1234',
  scopes: ['music:read'],
  expires_at: '2027-12-18T12:00:00Z',
  revoked_at: null,
  last_used_at: null,
  created_at: '2026-12-18T12:00:00Z',
  active: true,
  ...over,
})

describe('keyState', () => {
  it('is active, warns near expiry, and is unusable once expired or revoked', () => {
    expect(keyState(key(), NOW)).toEqual({ label: 'Active', tone: 'success', usable: true })
    expect(keyState(key({ expires_at: '2027-01-02T12:00:00Z' }), NOW)).toMatchObject({
      label: 'Expires in 15 days',
      tone: 'warning',
      usable: true,
    })
    expect(keyState(key({ expires_at: '2026-12-19T11:00:00Z' }), NOW).label).toBe(
      'Expires tomorrow',
    )
    expect(keyState(key({ expires_at: '2026-12-18T11:59:00Z' }), NOW)).toMatchObject({
      label: 'Expired',
      usable: false,
    })
    expect(keyState(key({ revoked_at: '2026-12-18T10:00:00Z' }), NOW)).toMatchObject({
      label: 'Revoked',
      usable: false,
    })
    expect(keyState(key({ expires_at: null }), NOW).label).toBe('Active')
  })
})

describe('form checks', () => {
  it('accepts the Aquakart client and refuses bad slugs, taken slugs and no scopes', () => {
    const ok = {
      slug: 'aquakart',
      name: 'Aquakart CRM',
      scopes: ['music:read', 'music:preview', 'music:recommend', 'music:render'],
    }
    expect(checkClient(ok)).toEqual({})
    expect(checkClient({ ...ok, slug: 'Aqua Kart' }).slug).toBeTruthy()
    expect(checkClient({ ...ok, slug: '1aqua' }).slug).toBeTruthy()
    expect(checkClient(ok, ['aquakart']).slug).toMatch(/already exists/)
    expect(checkClient({ ...ok, name: ' ' }).name).toBeTruthy()
    expect(checkClient({ ...ok, scopes: [] }).scopes).toBeTruthy()
  })

  it('accepts a 365-day key and refuses a bad lifetime or no name', () => {
    expect(checkKey({ name: 'aquakart-music', days: 365, scopes: ['music:read'] })).toEqual({})
    expect(checkKey({ name: 'k', days: 0, scopes: ['music:read'] }).days).toBeTruthy()
    expect(checkKey({ name: 'k', days: 3651, scopes: ['music:read'] }).days).toBeTruthy()
    expect(checkKey({ name: 'k', days: null, scopes: ['music:read'] }).days).toBeTruthy()
    expect(checkKey({ name: '', days: 30, scopes: ['music:read'] }).name).toBeTruthy()
    expect(checkKey({ name: 'k', days: 30, scopes: [] }).scopes).toBeTruthy()
  })
})

describe('labels', () => {
  it('names scopes and explains server codes', () => {
    expect(scopeLabel('music:recommend')).toBe('Recommend')
    expect(scopeLabel('music:future')).toBe('music:future')
    expect(errorText('client_exists', 409, '')).toMatch(/already exists/)
    expect(errorText('', 403, '')).toMatch(/admin/)
    expect(errorText('', 500, 'fallback')).toBe('fallback')
  })
})
