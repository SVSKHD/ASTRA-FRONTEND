import { watch } from 'vue'
import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { useTimeline } from '@/features/timeline/store'
import { normName } from './normalize'
// the store (and the Places API) load only when Places is used, never at start-up
const store = () => import('./store').then((m) => m.usePlaces())

/**
 * Places & trips actions (command bar /places and /trip, Bubbles, Timeline links), and sign-out
 * cleanup: when the session ends, nothing of this account's places stays in memory.
 */
export function install() {
  const ui = useUi()
  const openPlaces = () => {
    ui.setTab('timeline')
    useTimeline().mode = 'places'
  }
  provideActions({
    openPlaces,
    newTrip: (o) => {
      openPlaces()
      ui.open('tripEdit', { placeIds: o?.placeIds ?? [] })
    },
    openTrip: (q = '') => {
      openPlaces()
      const want = normName(q)
      if (!want) return ui.open('tripEdit', {})
      void store().then(async (pl) => {
        await pl.load()
        const exact = pl.trips.find((t) => t.id === q || normName(t.name) === want)
        const t = exact ?? pl.trips.find((t) => normName(t.name).includes(want) || t.destinations.some((d) => normName(d) === want))
        if (t) ui.open('trip', { id: t.id })
        else ui.toast(`No trip called “${q}”`, 'luggage')
      })
    },
  })
  const auth = useAuth()
  watch(
    () => auth.ph,
    (ph) => {
      if (ph === 'out') void store().then((pl) => pl.reset())
    },
  )
}
