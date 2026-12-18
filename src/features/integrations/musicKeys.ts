/**
 * Music API keys: the pure half (states, labels, form checks), testable without a server.
 * Nothing here holds or derives anything from a key's plaintext.
 */
import type { MusicKey } from '@/services/musicKeys'

export interface ScopeSpec {
  scope: string
  label: string
  hint: string
}

/** Every scope Aureon knows (app/music/scopes.py), in the order the forms list them. */
export const MUSIC_SCOPES: ScopeSpec[] = [
  { scope: 'music:read', label: 'Read', hint: 'List and look up tracks' },
  { scope: 'music:preview', label: 'Preview', hint: 'Stream short previews' },
  { scope: 'music:recommend', label: 'Recommend', hint: 'Tracks that fit a brief' },
  { scope: 'music:render', label: 'Render', hint: 'Render and download videos' },
  { scope: 'music:upload', label: 'Upload', hint: 'Upload licensed tracks' },
  { scope: 'music:write', label: 'Edit', hint: 'Change track details' },
  { scope: 'music:delete', label: 'Archive', hint: 'Archive tracks' },
]
export const scopeLabel = (s: string) => MUSIC_SCOPES.find((x) => x.scope === s)?.label ?? s
export const scopeSummary = (scopes: string[]) => scopes.map(scopeLabel).join(', ')

/** What a new client starts with: what a consumer app needs to find and render music. */
export const DEFAULT_CLIENT_SCOPES = ['music:read', 'music:preview', 'music:recommend', 'music:render']
export const DEFAULT_KEY_DAYS = 365
export const MAX_KEY_DAYS = 3650
export const SLUG_RE = /^[a-z][a-z0-9-]{1,62}$/

export type DraftErrors = Partial<Record<'slug' | 'name' | 'scopes' | 'days', string>>

export function checkClient(d: { slug: string; name: string; scopes: string[] }, taken: string[] = []): DraftErrors {
  const e: DraftErrors = {}
  const slug = d.slug.trim()
  if (!SLUG_RE.test(slug)) e.slug = 'Lower-case letters, digits and hyphens, starting with a letter'
  else if (taken.includes(slug)) e.slug = 'A client with this slug already exists'
  if (!d.name.trim()) e.name = 'Give the client a name'
  else if (d.name.trim().length > 200) e.name = 'At most 200 characters'
  if (!d.scopes.length) e.scopes = 'Pick at least one scope'
  return e
}

export function checkKey(d: { name: string; days: number | null; scopes: string[] }): DraftErrors {
  const e: DraftErrors = {}
  if (!d.name.trim()) e.name = 'Name the key after where it is used'
  else if (d.name.trim().length > 100) e.name = 'At most 100 characters'
  if (d.days === null || !Number.isInteger(d.days) || d.days < 1 || d.days > MAX_KEY_DAYS) e.days = `Between 1 and ${MAX_KEY_DAYS} days`
  if (!d.scopes.length) e.scopes = 'Pick at least one scope'
  return e
}

export interface KeyState {
  label: string
  /** a theme colour token */
  color: string
  usable: boolean
}
/** Keys this close to expiry are flagged, so there is time to regenerate and hand over. */
export const EXPIRY_WARN_DAYS = 30

export function keyState(k: MusicKey, now = Date.now()): KeyState {
  if (k.revoked_at) return { label: 'Revoked', color: 'var(--text3)', usable: false }
  const exp = k.expires_at ? Date.parse(k.expires_at) : null
  if (exp !== null && exp <= now) return { label: 'Expired', color: 'var(--bad)', usable: false }
  if (exp !== null) {
    const days = Math.ceil((exp - now) / 864e5)
    if (days <= EXPIRY_WARN_DAYS) return { label: days === 1 ? 'Expires tomorrow' : `Expires in ${days} days`, color: 'var(--warn)', usable: true }
  }
  return { label: 'Active', color: 'var(--ok)', usable: true }
}

export const shortDate = (iso: string | null | undefined, never = 'Never') =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : never

/** Sentences for the codes the admin routes answer with. */
const ERROR_TEXT: Record<string, string> = {
  client_exists: 'A client with this slug already exists',
  scope_not_allowed: 'The key asks for a scope its client does not have',
  unknown_scope: 'Aureon does not know one of these scopes',
  no_scopes: 'The client no longer grants any of this key’s scopes',
  key_revoked: 'This key is already revoked. Issue a new one instead',
  not_found: 'It is gone: someone may have changed it. Reload the list',
}
export function errorText(e: unknown, fallback: string): string {
  const { status, code, message } = (e ?? {}) as { status?: number; code?: string; message?: string }
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]
  if (status === 403) return 'Only an Aureon admin can manage music API keys'
  if (status === 422) return 'Aureon refused these details. Check the fields'
  return message || fallback
}
