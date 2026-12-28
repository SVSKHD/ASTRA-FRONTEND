/**
 * Ties an authorization response to the signed-in session that started it.
 *
 * Starting creates a random `state`. The browser keeps only a SHA-256 of that state together
 * with the Aureon session id, for ten minutes; neither value itself is stored. A response is
 * accepted once, and only when its state and the current session produce the same digest.
 */
const KEY = 'spasta-oauth-inspector'
export const START_TTL_MS = 10 * 60_000

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
async function digest(session: string, state: string) {
  const data = new TextEncoder().encode(JSON.stringify([session, state]))
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
}

/** A new `state` for this session. It replaces the previous one. Throws if it can't be kept. */
export async function beginRequest(session: string, now = Date.now()): Promise<string> {
  const state = hex(crypto.getRandomValues(new Uint8Array(32)))
  localStorage.setItem(KEY, JSON.stringify({ d: await digest(session, state), exp: now + START_TTL_MS }))
  return state
}

/** Is this the state of the request now open for this session? Uses nothing up. */
export async function isOpenRequest(session: string, state: string, now = Date.now()): Promise<boolean> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || 'null') as { d?: unknown; exp?: unknown } | null
    return !!kept && typeof kept.exp === 'number' && kept.exp > now && kept.d === (await digest(session, state))
  } catch {
    return false
  }
}

export class StaleState extends Error {}

/**
 * The state for a pasted authorization URL. One that already carries this session's open state
 * keeps it: whoever made the link (a command line tool, say) expects exactly that value back.
 * An older value of ours can't be honoured and is refused, never swapped silently.
 */
export async function stateFor(pasted: string, session: string, now = Date.now()): Promise<string> {
  const had = new URL(pasted.trim()).searchParams.getAll('state')
  if (had.length === 1 && (await isOpenRequest(session, had[0], now))) return had[0]
  if (had.some((s) => /^[0-9a-f]{64}$/.test(s))) throw new StaleState('This link carries a state value that is no longer open here. Copy a new state value and make the link again.')
  return beginRequest(session, now)
}

/** Short and safe to show or compare: the random value can't be worked out from it. */
export async function fingerprint(state: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state)))).slice(0, 8)
}

/** True once for the response this session asked for. A wrong response leaves the request open. */
export async function acceptResponse(session: string, state: string | null, now = Date.now()): Promise<boolean> {
  let kept: { d?: unknown; exp?: unknown } | null = null
  try {
    kept = JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    return false
  }
  if (!kept) return false
  if (typeof kept.exp !== 'number' || kept.exp <= now) {
    localStorage.removeItem(KEY)
    return false
  }
  if (!state || kept.d !== (await digest(session, state))) return false
  localStorage.removeItem(KEY)
  return true
}

/**
 * The provider's authorization URL with our `state` and callback address set. Everything else
 * in it is left as pasted. Throws a readable message when it can't be used.
 */
export function authorizationUrl(pasted: string, state: string, callback: string): string {
  let u: URL
  try {
    u = new URL(pasted.trim())
  } catch {
    throw new Error('Paste the full authorization URL, starting with https://')
  }
  if (u.protocol !== 'https:') throw new Error('The authorization URL must start with https://')
  if (u.searchParams.get('response_mode') === 'form_post') throw new Error('This page can’t receive response_mode=form_post. Use query or fragment.')
  u.searchParams.set('state', state)
  u.searchParams.set('redirect_uri', callback)
  return u.href
}
