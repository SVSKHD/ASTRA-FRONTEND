import { provideActions } from '@/features/actions'

/**
 * Registers this feature's actions (see AppActions).
 * The Chat tab is a workspace foundation only: no composer, model picker, conversations or
 * messaging yet. Those arrive with their own requirements; nothing here talks to a model.
 */
export function install() {
  provideActions({})
}
