/**
 * /profile: the public profile page, outside the sign-in gate. `?view=timeline` opens the career
 * timeline directly; switching views keeps the address in step (replaceState, so Back still
 * leaves the page) and each view remembers its own scroll position.
 */
import { ref } from 'vue'
import type { ProfileView } from './types'

const PATH = '/profile'
const here = () => (globalThis.location?.pathname || '').replace(/\/+$/, '') === PATH
const readView = (): ProfileView => (new URLSearchParams(globalThis.location?.search || '').get('view') === 'timeline' ? 'timeline' : 'portfolio')

const open = ref(here())
const view = ref<ProfileView>(readView())
/** the owner asked to sign in from the profile page */
const signIn = ref(false)
const scroll: Record<ProfileView, number> = { portfolio: 0, timeline: 0 }
let bound = false

function setView(v: ProfileView) {
  if (v === view.value) return
  view.value = v
  const u = new URL(location.href)
  if (v === 'timeline') u.searchParams.set('view', 'timeline')
  else u.searchParams.delete('view')
  history.replaceState(history.state, '', u.pathname + u.search + u.hash)
}

export function useProfileRoute() {
  if (!bound && typeof window !== 'undefined') {
    bound = true
    window.addEventListener('popstate', () => {
      open.value = here()
      view.value = readView()
    })
  }
  return { open, view, signIn, scroll, setView }
}
