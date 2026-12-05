import { defineStore } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { seedMailSuggestions } from '@/data/seed'
import { useMockAdapters } from '@/api/client'
import type { MailSuggestion } from '@/types'

/**
 * Gmail Intelligence state (MockGmailAdapter until Aureon has a Gmail agent).
 * Behaviour (approve/reject/link/merge, follow-up deadline changes) lives in
 * src/features/v4/mail.ts.
 */
export interface MailSettings {
  tab: 'sug' | 'done' | 'acct' | 'rules' | string
  paused: boolean
  syncing: boolean
  last: number
  accts: { id: string; email: string; paused: boolean }[]
  adding: boolean
  discon: string | null
  hist: string
  promo: boolean
  imp: boolean
  /** trusted senders, labels, keywords and exclusions */
  snd: string[]
  lbl: string[]
  kw: string[]
  ex: string[]
}

export const useMail = defineStore('mail', () => {
  const mock = useMockAdapters()
  /** Aureon has no Gmail agent yet: in production there are no accounts and no suggestions. */
  const supported = mock
  const mail = reactive<MailSettings>({
    tab: 'sug', paused: false, syncing: false, last: mock ? Date.now() - 4 * 6e4 : 0,
    accts: mock ? [{ id: 'ga1', email: 'owner@aquakart.in', paused: false }] : [],
    adding: false, discon: null, hist: '30d', promo: true, imp: false,
    snd: mock ? ['vortexpumps.in', 'aquakart.in', 'registrar.example'] : [], lbl: mock ? ['Inbox', 'Suppliers', 'Billing'] : ['Inbox'],
    kw: ['invoice', 'due', 'deadline', 'PO', 'renewal'], ex: ['newsletter@*', 'Promotions', 'Social'],
  })
  const suggestions = ref<MailSuggestion[]>(mock ? seedMailSuggestions() : [])
  /** suggestion being edited before approval */
  const editing = ref<MailSuggestion | null>(null)
  const pendingCount = computed(() => suggestions.value.filter((x) => x.status === 'pending').length)

  function update(id: string, p: Partial<MailSuggestion>) {
    suggestions.value = suggestions.value.map((x) => (x.id === id ? { ...x, ...p } : x))
  }
  return { supported, mail, suggestions, editing, pendingCount, update }
})
