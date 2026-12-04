/** Aureon voice routes (the backend's five intents) → where they open in this app. Anything else is ignored. */
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'

export function voiceRoute(route: string | null | undefined, note?: string | null): { say: string; go: () => void } | null {
  if (typeof route !== 'string') return null
  const act = useActions()
  const ui = useUi()
  const sfx = note ? ` (${note})` : ''
  if (/^\/dev\/approvals$/.test(route) || /^\/dev\/approvals\/[0-9a-f-]{1,40}$/.test(route) || /^\/dev\/approvals\/\d{1,12}$/.test(route))
    return { say: 'Opening your approval inbox' + sfx, go: () => act.openInbox() }
  if (/^\/dev\/agents$/.test(route)) return { say: 'Opening agents' + sfx, go: () => act.openAgents() }
  if (/^\/dev\/repairs$/.test(route)) return { say: 'Opening agents · repairs run on the coding agent' + sfx, go: () => act.openAgents() }
  const pr = route.match(/^\/dev\/prs\/(\d{1,7})$/)
  if (pr) return { say: `Opening GitHub for PR #${pr[1]}` + sfx, go: () => (ui.close('voice'), act.openGithub()) }
  return null
}
