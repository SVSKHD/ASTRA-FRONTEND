import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'

/** Registers this feature's actions (see AppActions). */
export function install() {
  const ui = useUi()
  provideActions({
    openSearch: (q = '') => ui.open('search', { q }),
    openTheme: () => ui.open('theme'),
    openSettings: (section = null) => ui.open('settings', { section }),
  })
}
