import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'

/** Registers this feature's actions (see AppActions). */
export function install() {
  const ui = useUi()
  provideActions({
    openReminders: () => ui.open('rem', {}),
    newReminder: (init) => ui.open('remEdit', { init: init || {} }),
    openReminder: (id, occurrence) => ui.open('remEdit', { id, occ: occurrence ?? null }),
  })
}
