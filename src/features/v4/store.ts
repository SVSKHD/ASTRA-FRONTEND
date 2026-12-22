import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { useMockAdapters } from '@/api/client'
import { seedApprovals } from '@/data/seed'
import { approvalsService } from '@/services/approvals'
import type { AureonApproval } from '@/types'

export type InboxFilter = 'all' | 'bubbles' | 'gmail' | 'aureon'

/**
 * View state for the v4 surfaces (Account, Approval inbox, Orchestration).
 * Gmail state lives in stores/mail, connection status in stores/connection.
 */
export const useV4 = defineStore('v4', () => {
  /** Aureon approvals (GET /v1/approvals/inbox; fixtures in mock mode). */
  // mock mode shows the prototype's two sample approvals; Aureon mode starts empty until the inbox loads
  const approvals = ref<AureonApproval[]>(useMockAdapters() ? seedApprovals() : [])
  const inboxFilter = ref<InboxFilter>('all')
  /** inbox items deferred with "Later" this session */
  const later = reactive<Record<string, boolean>>({})
  /** bulk-approve preview open */
  const bulk = ref(false)
  /**
   * Password re-auth per approval. Lives only in this view state while the field is
   * open; cleared as soon as the decision is sent or cancelled. Never persisted.
   */
  const pw = reactive<Record<string, { v: string; err: string }>>({})
  /** selected orchestration node */
  const orchSel = ref('api')
  /** "Sign out everywhere" armed (second tap confirms) */
  const acctAll = ref(false)

  async function loadApprovals() {
    if (useMockAdapters()) return
    // errors propagate to the Aureon sync store, which records them per source
    approvals.value = await approvalsService.inbox()
  }
  function setApproval(id: string, status: AureonApproval['status']) {
    approvals.value = approvals.value.map((a) => (a.id === id ? { ...a, status } : a))
  }

  return { approvals, inboxFilter, later, bulk, pw, orchSel, acctAll, loadApprovals, setApproval }
})
