/**
 * Branches of the repository open in the GitHub dialog: the list from Aureon, the tree worked out
 * from each branch's recent commits (read a few at a time, cancelled when another repository is
 * opened), and deletes waiting for approval.
 *
 * Deleting is gated by Aureon: the request waits in the approvals inbox and nothing is deleted
 * until it is approved there. Until the branch is really gone it shows "Waiting for approval";
 * that marker is kept on this device (no secrets, just repo + branch + approval id) and cleared
 * once Aureon's list no longer has the branch or the approval has expired.
 */
import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { githubService } from '@/services/github'
import { refusal } from '@/services/approvals'
import { useUi } from '@/stores/ui'
import type { Repo } from '@/types'
import { buildBranchTree, type BranchInfo, type BranchNode } from './branchTree'

/** how many branches get their history read for the tree */
export const TREE_MAX = 40
const COMMITS = 50
const PARALLEL = 4
const FRESH_MS = 120_000
const PENDING_KEY = 'astra-branch-deletes'

interface RepoBranches {
  list: BranchInfo[]
  nodes: BranchNode[]
  loading: boolean
  /** commit histories read so far, for the tree */
  read: number
  error: string
  at: number
}
type Pending = Record<string, Record<string, { approvalId: string; expiresAt: string }>>

function loadPending(): Pending {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') as Pending
  } catch {
    return {}
  }
}

export const useBranches = defineStore('branches', () => {
  const ui = useUi()
  const byRepo = reactive<Record<string, RepoBranches>>({})
  const pending = reactive<Pending>(loadPending())
  const deleting = ref<string | null>(null)
  let ctrl: AbortController | null = null

  const savePending = () => {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    } catch {
      /* storage blocked: the marker just won't survive a reload */
    }
  }
  const isPending = (r: Repo, name: string) => !!pending[r.id]?.[name]

  async function load(r: Repo, force = false) {
    const cur = byRepo[r.id]
    if (cur?.loading || (!force && cur && Date.now() - cur.at < FRESH_MS && !cur.error)) return
    ctrl?.abort()
    const my = new AbortController()
    ctrl = my
    byRepo[r.id] = { list: cur?.list ?? [], nodes: cur?.nodes ?? [], loading: true, read: 0, error: '', at: cur?.at ?? 0 }
    const st = byRepo[r.id] // the reactive proxy, so the pane sees every change
    try {
      const list = await githubService.branches(r)
      if (my.signal.aborted) return
      st.list = list
      settlePending(r, list)
      // the tree: default branch first, then the rest by name, up to TREE_MAX histories
      const names = [r.branch, ...list.map((b) => b.name).filter((n) => n !== r.branch).sort((a, b) => a.localeCompare(b))].slice(0, TREE_MAX)
      const commits: Record<string, string[]> = {}
      let i = 0
      const worker = async () => {
        while (i < names.length && !my.signal.aborted) {
          const name = names[i++]
          try {
            commits[name] = await githubService.branchCommits(r, name, COMMITS, my.signal)
          } catch {
            /* that branch just shows without counts */
          }
          st.read++
        }
      }
      await Promise.all(Array.from({ length: PARALLEL }, worker))
      if (my.signal.aborted) return
      const shown = list.filter((b) => names.includes(b.name))
      st.nodes = buildBranchTree(r.branch, shown, commits)
      st.at = Date.now()
    } catch (e) {
      if (!my.signal.aborted) st.error = refusal(e, 'Couldn’t read branches from Aureon')
    } finally {
      if (ctrl === my) ctrl = null
      st.loading = false
    }
  }
  function cancel() {
    ctrl?.abort()
    ctrl = null
  }

  /** a branch Aureon no longer lists was deleted (approved); an expired request is dropped */
  function settlePending(r: Repo, list: BranchInfo[]) {
    const p = pending[r.id]
    if (!p) return
    const names = new Set(list.map((b) => b.name))
    for (const [name, x] of Object.entries(p)) {
      if (!names.has(name)) {
        delete p[name]
        ui.toast(`${name} was deleted`, 'delete')
      } else if (Date.parse(x.expiresAt) < Date.now()) delete p[name]
    }
    if (!Object.keys(p).length) delete pending[r.id]
    savePending()
  }

  /** Ask Aureon to delete a branch (it waits for approval in the inbox). */
  async function requestDelete(r: Repo, name: string) {
    if (name === r.branch) return
    deleting.value = name
    try {
      const g = await githubService.deleteBranch(r, name)
      ;(pending[r.id] ??= {})[name] = { approvalId: g.approvalId, expiresAt: g.expiresAt }
      savePending()
      ui.toast(`Delete of ${name} is waiting for your approval`, 'approval')
    } catch (e) {
      ui.toast(refusal(e, 'Aureon didn’t accept the delete'), 'error')
    } finally {
      deleting.value = null
    }
  }

  /**
   * Ask Aureon to delete several branches. Each one is its own approval in the inbox; the result
   * says how many were sent and which were refused (with the reason), never more than that.
   */
  const bulk = ref<{ done: number; total: number } | null>(null)
  async function requestDeleteMany(r: Repo, names: string[]): Promise<{ sent: string[]; failed: { name: string; why: string }[] }> {
    const todo = names.filter((n) => n !== r.branch && !isPending(r, n))
    const sent: string[] = []
    const failed: { name: string; why: string }[] = []
    bulk.value = { done: 0, total: todo.length }
    let i = 0
    const worker = async () => {
      while (i < todo.length) {
        const name = todo[i++]
        try {
          const g = await githubService.deleteBranch(r, name)
          ;(pending[r.id] ??= {})[name] = { approvalId: g.approvalId, expiresAt: g.expiresAt }
          savePending()
          sent.push(name)
        } catch (e) {
          failed.push({ name, why: refusal(e, 'Aureon didn’t accept the delete') })
        }
        bulk.value = { done: sent.length + failed.length, total: todo.length }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(2, todo.length) }, worker))
    } finally {
      bulk.value = null
    }
    const n = sent.length
    if (n && !failed.length) ui.toast(`${n} delete${n === 1 ? ' is' : 's are'} waiting for your approval`, 'approval')
    else if (n) ui.toast(`${n} sent for approval · ${failed.length} refused: ${failed[0].why}`, 'error')
    else if (failed.length) ui.toast(failed.length === 1 ? failed[0].why : `None sent · ${failed[0].why}`, 'error')
    return { sent, failed }
  }

  return { byRepo, pending, deleting, bulk, isPending, load, cancel, requestDelete, requestDeleteMany }
})
