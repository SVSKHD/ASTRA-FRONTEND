// Music API clients and keys (backend docs/46-music.md, /api/v1/music/admin/*): the pure half
// of Settings → Music API, so states, labels and form checks are testable without a server.
//
// A key's plaintext exists only in the response that creates or regenerates it. The page keeps
// it in one component ref while the "copy your key" dialog is open and drops it when that
// closes; nothing here stores, logs or derives anything from it.
import type { Schemas } from '@/control/api'

export type MusicClient = Schemas['ClientOut']
export type MusicKey = Schemas['KeyOut']
export type MusicKeyCreated = Schemas['KeyCreatedOut']

export interface ScopeSpec {
  scope: string
  label: string
  hint: string
}

/** Every scope the server knows (app/music/scopes.py), in the order the form lists them. */
export const MUSIC_SCOPES: ScopeSpec[] = [
  { scope: 'music:read', label: 'Read', hint: 'List and look up tracks and categories.' },
  { scope: 'music:preview', label: 'Preview', hint: 'Stream short previews.' },
  { scope: 'music:recommend', label: 'Recommend', hint: 'Ask for tracks that fit a brief.' },
  { scope: 'music:render', label: 'Render', hint: 'Render videos and download them.' },
  { scope: 'music:upload', label: 'Upload', hint: 'Upload licensed tracks.' },
  { scope: 'music:write', label: 'Edit', hint: 'Change track details.' },
  { scope: 'music:delete', label: 'Archive', hint: 'Archive tracks.' },
]

export const scopeLabel = (s: string): string => MUSIC_SCOPES.find((x) => x.scope === s)?.label ?? s

/** What a new client starts with: what a consumer app needs to find and render music. */
export const DEFAULT_CLIENT_SCOPES = [
  'music:read',
  'music:preview',
  'music:recommend',
  'music:render',
]
export const DEFAULT_KEY_DAYS = 365
export const MAX_KEY_DAYS = 3650
export const SLUG_RE = /^[a-z][a-z0-9-]{1,62}$/

export interface ClientDraft {
  slug: string
  name: string
  scopes: string[]
}
export interface KeyDraft {
  name: string
  days: number | null
  scopes: string[]
}
export type DraftErrors = Partial<Record<'slug' | 'name' | 'scopes' | 'days', string>>

export function checkClient(d: ClientDraft, taken: string[] = []): DraftErrors {
  const e: DraftErrors = {}
  const slug = d.slug.trim()
  if (!SLUG_RE.test(slug))
    e.slug = 'Lower-case letters, digits and hyphens, starting with a letter (2 to 63).'
  else if (taken.includes(slug)) e.slug = 'A client with this slug already exists.'
  if (!d.name.trim()) e.name = 'Give the client a name.'
  else if (d.name.trim().length > 200) e.name = 'At most 200 characters.'
  if (!d.scopes.length) e.scopes = 'Pick at least one scope.'
  return e
}

export function checkKey(d: KeyDraft): DraftErrors {
  const e: DraftErrors = {}
  if (!d.name.trim()) e.name = 'Name the key after where it is used.'
  else if (d.name.trim().length > 100) e.name = 'At most 100 characters.'
  if (d.days === null || !Number.isInteger(d.days) || d.days < 1 || d.days > MAX_KEY_DAYS)
    e.days = `Between 1 and ${MAX_KEY_DAYS} days.`
  if (!d.scopes.length) e.scopes = 'Pick at least one scope.'
  return e
}

export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info'
export interface KeyState {
  label: string
  tone: Tone
  /** Neither revoked nor expired. */
  usable: boolean
}

const DAY = 86_400_000
/** Keys this close to expiry are flagged, so there is time to regenerate and hand over. */
export const EXPIRY_WARN_DAYS = 30

export function keyState(k: MusicKey, now = Date.now()): KeyState {
  if (k.revoked_at) return { label: 'Revoked', tone: 'neutral', usable: false }
  const exp = k.expires_at ? Date.parse(k.expires_at) : null
  if (exp !== null && exp <= now) return { label: 'Expired', tone: 'danger', usable: false }
  if (exp !== null) {
    const days = Math.ceil((exp - now) / DAY)
    if (days <= EXPIRY_WARN_DAYS)
      return {
        label: days === 1 ? 'Expires tomorrow' : `Expires in ${days} days`,
        tone: 'warning',
        usable: true,
      }
  }
  return { label: 'Active', tone: 'success', usable: true }
}

/** "18 Dec 2027", or "Never" for a key without expiry. */
export function shortDate(iso: string | null | undefined, never = 'Never'): string {
  if (!iso) return never
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Sentences for the error codes the admin routes answer with. */
const ERROR_TEXT: Record<string, string> = {
  client_exists: 'A client with this slug already exists.',
  scope_not_allowed: 'The key asks for a scope its client does not have.',
  unknown_scope: 'The server does not know one of these scopes.',
  no_scopes: 'The client no longer grants any of this key’s scopes. Edit the client first.',
  key_revoked: 'This key is already revoked. Issue a new key instead.',
  not_found: 'It is gone: someone else may have changed it. Reload the list.',
}

export function errorText(code: string, status: number, fallback: string): string {
  if (ERROR_TEXT[code]) return ERROR_TEXT[code]
  if (status === 401) return 'Your session has ended. Sign in again.'
  if (status === 403) return 'Only an Aureon admin can manage music API keys.'
  if (status === 422) return 'The server refused these details. Check the fields.'
  return fallback || 'Aureon could not do that. Try again.'
}
