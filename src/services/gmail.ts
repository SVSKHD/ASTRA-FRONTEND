/**
 * Gmail Intelligence — contract only. Aureon has no Gmail agent yet
 * (Integration Report §5.2); the UI runs on MockGmailAdapter until it exists.
 *
 * Planned API:
 *   GET/POST/DELETE /v1/gmail/accounts, POST /v1/gmail/accounts/{id}/sync|pause
 *   GET /v1/gmail/suggestions, POST /v1/gmail/suggestions/{id}/decide
 * Email text is untrusted: the backend passes it to the model as data with redaction,
 * and no tool calls are derived from email content.
 */
import { mockDelay } from '@/api/client'
import { seedMailSuggestions } from '@/data/seed'
import type { MailSuggestion } from '@/types'

export type MailDecision = 'approve' | 'reject' | 'later' | 'ignore' | 'link' | 'merge'
export interface GmailService {
  suggestions(): Promise<MailSuggestion[]>
  decide(id: string, action: MailDecision, o?: { edits?: Partial<MailSuggestion>; target_id?: string }): Promise<void>
  sync(accountId: string): Promise<void>
}
export const gmailService: GmailService = {
  suggestions: async () => {
    await mockDelay(200)
    return seedMailSuggestions()
  },
  decide: async () => void (await mockDelay(250)),
  sync: async () => void (await mockDelay(1400)),
}
