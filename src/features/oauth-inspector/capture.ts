/**
 * Takes an OAuth response out of the address bar before anything else in the app runs.
 *
 * `main.ts` imports this module first: the query and fragment move into this module's memory
 * and the address becomes the bare callback path, so no later request, log line, history entry
 * or reload carries them. Nothing here is written to storage.
 */
export const CALLBACK_PATH = '/oauth/callback'

export const isCallbackPath = (pathname = globalThis.location?.pathname || '') => pathname.replace(/\/+$/, '') === CALLBACK_PATH

let held: string | null = null

export function captureCallback() {
  if (typeof window === 'undefined' || !isCallbackPath()) return
  if (!location.search && !location.hash) return
  held = location.href
  history.replaceState(null, '', CALLBACK_PATH)
}

/** The captured URL, handed over once. */
export function takeCallback(): string | null {
  const url = held
  held = null
  return url
}

captureCallback()
