/**
 * /studio: Spasta Studio's addresses. Like /storage it lies over the workspace and follows the
 * browser's history. Below it: /studio/access (administrators) and /studio/p/{brand}/{project}.
 */
import { computed, ref } from 'vue'

export type StudioPlace = { view: 'list' } | { view: 'access' } | { view: 'project'; brand: string; id: string }

const PATH = '/studio'
const KEY = 'astraPage'
const DEPTH = 'studioDepth'

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}
export function parseStudioPath(pathname: string): StudioPlace | null {
  const [root, view, brand, id, ...rest] = pathname.replace(/^\/+|\/+$/g, '').split('/')
  if (`/${root}` !== PATH) return null
  if (view === 'access' && !brand) return { view: 'access' }
  if (view === 'p' && brand && id && !rest.length && decode(brand) && decode(id)) return { view: 'project', brand: decode(brand), id: decode(id) }
  return { view: 'list' }
}
const pathOf = (p: StudioPlace) => (p.view === 'project' ? `${PATH}/p/${encodeURIComponent(p.brand)}/${encodeURIComponent(p.id)}` : p.view === 'access' ? `${PATH}/access` : PATH)

const here = () => parseStudioPath(globalThis.location?.pathname || '')
const place = ref<StudioPlace | null>(here())
const open = computed(() => !!place.value)
let bound = false

/** how many Studio entries lie above the one the person came from; 0 when opened by address */
const depth = () => {
  const s = history.state as Record<string, unknown> | null
  return s?.[KEY] === 'studio' ? Number(s[DEPTH]) || 0 : 0
}
function go(to: StudioPlace) {
  if (place.value && pathOf(place.value) === pathOf(to)) return
  history.pushState({ [KEY]: 'studio', [DEPTH]: depth() + 1 }, '', pathOf(to))
  place.value = to
}
const enter = () => void (open.value || go({ view: 'list' }))
/** From a project or the access page back to the list. */
function up() {
  if (!place.value || place.value.view === 'list') return
  place.value = { view: 'list' }
  if (depth()) history.back()
  else history.replaceState(history.state, '', PATH)
}
function leave() {
  if (!place.value) return
  place.value = null
  const n = depth()
  if (!n) return history.replaceState(history.state, '', '/')
  history.go(-n)
}

export function useStudioRoute() {
  if (!bound && typeof window !== 'undefined') {
    bound = true
    window.addEventListener('popstate', () => (place.value = here()))
  }
  return { place, open, enter, go, up, leave }
}
