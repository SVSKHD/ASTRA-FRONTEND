import { builtinEnvironments, type Environment } from 'vitest/environments'

/**
 * Vitest's jsdom environment, made to behave the same on every supported Node (>=22).
 *
 * 1. One realm for the fetch stack. jsdom installs its own AbortController/AbortSignal, but
 *    fetch, Request and Response stay Node's (undici). Node 22 (undici 6) accepted any
 *    AbortSignal-shaped object in `new Request(url, { signal })`; Node 26 (undici 8) checks the
 *    brand and throws "RequestInit: Expected signal to be an instance of AbortSignal". openapi-fetch
 *    builds every request with `new Request(url, { signal })`, so on newer Node every
 *    cancellable call failed before it was sent. In a browser, fetch and AbortController come
 *    from the same window; here we keep Node's AbortController/AbortSignal so they match
 *    Node's fetch again. Nothing in the app passes a signal to a DOM API (addEventListener
 *    `{ signal }`), which would need jsdom's.
 *
 * 2. jsdom's Web Storage. Newer Node (26 here) defines its own `localStorage`/`sessionStorage` globals
 *    (undefined unless --localstorage-file is given). Vitest only copies jsdom's window keys
 *    that the global does not already have, so jsdom's storage was skipped and tests saw
 *    Node's empty accessor. Removing Node's accessors for the test lets jsdom install its own.
 */
const FETCH_REALM = ['AbortController', 'AbortSignal'] as const
const NODE_STORAGE = ['localStorage', 'sessionStorage'] as const

export default {
  name: 'jsdom',
  transformMode: 'web',
  async setup(global: Record<string, unknown>, options) {
    const storage = new Map<string, PropertyDescriptor>()
    for (const key of NODE_STORAGE) {
      const d = Object.getOwnPropertyDescriptor(global, key)
      if (d?.get) {
        storage.set(key, d)
        delete global[key]
      }
    }
    const node = FETCH_REALM.map((key) => [key, global[key]] as const)
    const env = await builtinEnvironments.jsdom.setup(global, options)
    for (const [key, value] of node) if (value) global[key] = value
    return {
      async teardown(g: Record<string, unknown>) {
        await env.teardown(g)
        storage.forEach((d, key) => Object.defineProperty(g, key, d))
      },
    }
  },
} satisfies Environment
