import { provideActions, useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useCalendar } from './store'

/** Registers this feature's actions (see AppActions). */
export function install() {
  const ui = useUi()
  // create the store now so the header title is set before the tab is first shown
  useCalendar()
  const prevPicker = useActions().openDatePicker
  provideActions({
    newEvent: (init) => ui.open('evt', { init: init || {} }),
    openEvent: (id) => ui.open('evt', { id }),
    openDatePicker: (kind) => (kind === 'calendar' ? ui.open('dp', { kind: 'calendar' }) : prevPicker(kind)),
  })
}
