/**
 * Reads whatever a provider sent back. No provider is known here: every parameter of the query
 * and the fragment is kept, in order, repeats included.
 */
export type ParamSource = 'query' | 'fragment'
export interface CallbackParam {
  id: number
  source: ParamSource
  name: string
  value: string
  /** hidden until the person reveals it */
  sensitive: boolean
}

/**
 * Masking fails safe: every value is treated as sensitive except the names the OAuth standards
 * define as public, and error details.
 */
const PUBLIC = new Set(['scope', 'token_type', 'expires_in', 'iss'])
const isError = (name: string) => /^error(?:$|[_.-])/i.test(name)
export const isSensitive = (name: string) => !PUBLIC.has(name.toLowerCase()) && !isError(name)

export function parseCallback(href: string): CallbackParam[] {
  const url = new URL(href)
  const out: CallbackParam[] = []
  const add = (source: ParamSource, text: string) => {
    for (const [name, value] of new URLSearchParams(text)) out.push({ id: out.length, source, name, value, sensitive: isSensitive(name) })
  }
  add('query', url.search)
  add('fragment', url.hash.slice(1))
  return out
}

/** `{ query, fragment }`; a repeated name becomes an array, so nothing is lost. */
export function toJson(params: CallbackParam[]): string {
  const group = (source: ParamSource) => {
    const m = new Map<string, string | string[]>()
    for (const p of params) {
      if (p.source !== source) continue
      const had = m.get(p.name)
      m.set(p.name, had === undefined ? p.value : [...(Array.isArray(had) ? had : [had]), p.value])
    }
    return Object.fromEntries(m)
  }
  return JSON.stringify({ query: group('query'), fragment: group('fragment') }, null, 2)
}

export interface OAuthError {
  code: string
  description: string
}
/** The error a provider reported, from any `error…` parameters it used. */
export function oauthError(params: CallbackParam[]): OAuthError | null {
  const errs = params.filter((p) => isError(p.name) && p.value)
  if (!errs.length) return null
  const by = (n: string) => errs.find((p) => p.name.toLowerCase() === n)?.value
  return {
    code: by('error') ?? by('error_code') ?? errs[0].value,
    description: by('error_description') ?? errs.find((p) => /message|desc/i.test(p.name))?.value ?? '',
  }
}

/** The one `state` of a response; none or several can't be matched to a request. */
export function stateOf(params: CallbackParam[]): string | null {
  const s = params.filter((p) => p.name === 'state')
  return s.length === 1 && s[0].value ? s[0].value : null
}
