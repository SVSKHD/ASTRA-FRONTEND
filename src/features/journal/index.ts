import { watch } from 'vue'
import { provideActions } from '@/features/actions'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { useJournal } from './store'

/** Journal actions; trades load when the Journal or the Calendar is open and clear at sign-out. */
export function install() {
  const ui = useUi()
  const auth = useAuth()
  provideActions({
    newTrade: (init) => ui.open('tradeEdit', { init: init ?? {} }),
    openTradeEntry: (id) => ui.open('tradeEdit', { id }),
  })
  watch(
    () => [auth.signedIn, ui.tab] as const,
    ([signedIn, tab]) => {
      if (signedIn && (tab === 'journal' || tab === 'calendar')) void useJournal().load()
    },
    { immediate: true },
  )
  watch(
    () => [auth.ph, auth.user?.email] as const,
    ([ph, who], [, before]) => {
      if (ph === 'out' || (before && who !== before)) useJournal().reset()
    },
  )
}
