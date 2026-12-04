import { provideActions } from '@/features/actions'

/** Registers this feature's actions (see AppActions). The Timeline tab has no cross-feature actions. */
export function install() {
  provideActions({})
}
