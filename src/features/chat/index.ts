import { provideActions } from '@/features/actions'

/**
 * Registers this feature's actions (see AppActions).
 * AI Chat: conversations with Claude (and other configured providers) through Aureon, Compare,
 * voice, task/note extraction and artifacts (docs/ai-workspace-api.md, docs/plans/ai-workspace.md).
 */
export function install() {
  provideActions({})
}
