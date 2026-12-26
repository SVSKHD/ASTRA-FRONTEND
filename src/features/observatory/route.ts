/**
 * /observatory: the Agent Observatory's address. A full page in the app frame like /storage: it is
 * opened from the header menu and follows the browser's history, so Back (or an edge swipe)
 * returns to the workspace, which stays mounted underneath.
 */
import { ref } from 'vue'

const PATH = '/observatory'
const KEY = 'astraPage'
const here = () => (globalThis.location?.pathname || '').replace(/\/+$/, '') === PATH
const open = ref(here())
let bound = false

function enter() {
  if (open.value) return
  history.pushState({ [KEY]: 'observatory' }, '', PATH)
  open.value = true
}
function leave() {
  if (!open.value) return
  open.value = false
  // opened from inside the app: Back is the entry below. Opened by address: there is none.
  if ((history.state as Record<string, unknown> | null)?.[KEY] === 'observatory') history.back()
  else history.replaceState(history.state, '', '/')
}

export function useObservatoryRoute() {
  if (!bound && typeof window !== 'undefined') {
    bound = true
    window.addEventListener('popstate', () => (open.value = here()))
  }
  return { open, enter, leave }
}
