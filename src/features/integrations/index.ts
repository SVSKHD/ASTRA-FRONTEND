import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'

/** Registers this feature's actions (see AppActions). */
export function install() {
  const ui = useUi()
  provideActions({
    openAgents: () => ui.open('agents', {}),
    openGithub: () => ui.open('gh', {}),
    openKeys: () => ui.open('keys', {}),
    openMusicKeys: () => ui.open('mKeys', {}),
    openTrade: () => ui.open('trade', {}),
  })
}
