import { provideActions } from '@/features/actions'
import { useUi } from '@/stores/ui'

/** Registers the v4 surfaces: Account, Gmail Intelligence, Approval inbox, Connections, Orchestration. */
export function install() {
  provideActions({
    openAccount: () => useUi().open('acct'),
    openMail: () => useUi().open('mail'),
    openInbox: () => useUi().open('inbox'),
    openConnections: () => useUi().open('sync'),
    openOrchestration: () => useUi().open('orch'),
  })
}
