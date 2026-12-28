/** State of the OAuth Callback Inspector. Callback data lives in memory only. */
import { computed, ref, shallowRef } from 'vue'
import { authService } from '@/services/auth'
import { acceptResponse } from './binding'
import { takeCallback } from './capture'
import { oauthError, parseCallback, stateOf, toJson, type CallbackParam } from './params'

/** how long an accepted response stays on screen */
export const KEEP_MS = 5 * 60_000

export type Phase = 'start' | 'checking' | 'unchecked' | 'ready' | 'refused' | 'cleared'

export async function currentSession(): Promise<string> {
  const s = (await authService.sessions()).find((x) => x.cur)
  if (!s) throw new Error('No current session')
  return s.id
}

export function useInspector() {
  const phase = ref<Phase>('start')
  const params = shallowRef<CallbackParam[]>([])
  const refused = shallowRef<{ names: string[]; error: string }>({ names: [], error: '' })
  const clearAt = ref(0)
  let href: string | null = takeCallback()
  let timer: ReturnType<typeof setTimeout> | undefined

  const error = computed(() => oauthError(params.value))

  function drop() {
    clearTimeout(timer)
    href = null
    params.value = []
    clearAt.value = 0
  }
  function clear() {
    const had = phase.value !== 'start'
    drop()
    refused.value = { names: [], error: '' }
    if (had) phase.value = 'cleared'
  }

  /** Match the response to this session; one that doesn't match is dropped, values unseen. */
  async function check() {
    if (!href || phase.value === 'checking') return
    phase.value = 'checking'
    const url = href
    let ok: boolean
    const list = parseCallback(url)
    try {
      ok = await acceptResponse(await currentSession(), stateOf(list))
    } catch {
      if (href === url) phase.value = 'unchecked'
      return
    }
    if (href !== url) return // cleared while checking
    if (ok) {
      params.value = list
      clearAt.value = Date.now() + KEEP_MS
      timer = setTimeout(clear, KEEP_MS)
      phase.value = 'ready'
      return
    }
    const code = list.find((p) => p.name === 'error')?.value ?? ''
    drop()
    // names only, and an error code only when it is shaped like one: this text may come from anyone
    refused.value = { names: [...new Set(list.map((p) => p.name))].slice(0, 30), error: /^[a-z0-9_.-]{1,60}$/i.test(code) ? code : '' }
    phase.value = 'refused'
  }

  return { phase, params, refused, error, clearAt, check, clear, url: () => href ?? '', json: () => toJson(params.value) }
}
