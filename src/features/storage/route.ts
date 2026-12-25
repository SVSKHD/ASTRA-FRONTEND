/**
 * /storage: the Storage Manager's address. Like /uikit it is a full page in the app frame, but it
 * can also be opened from the header menu, so it follows the browser's history: Back (or an edge
 * swipe) returns to the workspace, which stays mounted underneath.
 */
import { ref } from 'vue'

const PATH = '/storage'
const KEY = 'astraPage'
const here = () => (globalThis.location?.pathname || '').replace(/\/+$/, '') === PATH
const open = ref(here())
let bound = false

function enter() {
  if (open.value) return
  history.pushState({ [KEY]: 'storage' }, '', PATH)
  open.value = true
}
function leave() {
  if (!open.value) return
  open.value = false
  // opened from inside the app: Back is the entry below. Opened by address: there is none.
  if ((history.state as Record<string, unknown> | null)?.[KEY] === 'storage') history.back()
  else history.replaceState(history.state, '', '/')
}

export function useStorageRoute() {
  if (!bound && typeof window !== 'undefined') {
    bound = true
    window.addEventListener('popstate', () => (open.value = here()))
  }
  return { open, enter, leave }
}
