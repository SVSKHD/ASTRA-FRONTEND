/**
 * Branches of the repository open in the GitHub dialog: the list from Aureon, the tree worked out
 * from each branch's recent commits (read a few at a time, cancelled when another repository is
 * opened), and deletes waiting for approval.
 *
 * Deleting is gated by Aureon (an approval that needs the password). The person confirms once with
 * the password and the app requests and approves in one step (deleteNow); a request left open
 * (approved elsewhere, an older version of the app) still shows and can be approved or withdrawn. Until the branch is really gone it shows "Waiting for approval";
 * that marker is kept on this device (no secrets, just repo + branch + approval id) and cleared
 * once Aureon's list no longer has the branch or the approval has expired.
 */
import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { githubService } from '@/services/github'
import { approvalsService, refusal, type ApprovalOutcome } from '@/services/approvals'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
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
/**
 * A delete request and where it stands. Only `waiting` is still open; the others say why the
 * branch is still there (shown on the branch until dismissed or asked again), never silently.
 */
export type DeleteState = 'waiting' | 'failed' | 'denied' | 'expired' | 'invalidated'
export interface PendingDelete {
  approvalId: string
  expiresAt: string
  state?: DeleteState
  reason?: string
}
type Pending = Record<string, Record<string, PendingDelete>>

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
  /** progress of a batch (send or approve) */
  const bulk = ref<{ done: number; total: number } | null>(null)
  let ctrl: AbortController | null = null

  const savePending = () => {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    } catch {
      /* storage blocked: the marker just won't survive a reload */
    }
  }
  /** a delete request is open (waiting for approval) */
  const isPending = (r: Repo, name: string) => (pending[r.id]?.[name]?.state ?? 'waiting') === 'waiting' && !!pending[r.id]?.[name]
  /** repos seen by load(), so an approval decided elsewhere (the inbox) can re-read the right one */
  const repos = new Map<string, Repo>()

  async function load(r: Repo, force = false) {
    repos.set(r.id, r)
    const cur = byRepo[r.id]
    if (cur?.loading) return
    if (!force && cur && Date.now() - cur.at < FRESH_MS && !cur.error) {
      // the list is fresh, but a request may have been decided meanwhile (in the inbox)
      if (Object.keys(pending[r.id] ?? {}).length) void checkPending(r)
      return
    }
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
      void checkPending(r)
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

  /** a branch Aureon no longer lists was deleted; a request past its expiry says so (kept, not dropped) */
  function settlePending(r: Repo, list: BranchInfo[]) {
    const p = pending[r.id]
    if (!p) return
    const names = new Set(list.map((b) => b.name))
    for (const [name, x] of Object.entries(p)) {
      if (!names.has(name)) {
        delete p[name]
        ui.toast(`${name} was deleted`, 'delete')
      } else if ((x.state ?? 'waiting') === 'waiting' && Date.parse(x.expiresAt) < Date.now()) {
        Object.assign(x, { state: 'expired', reason: 'The request expired before it was approved, so nothing was deleted.' })
      }
    }
    if (!Object.keys(p).length) delete pending[r.id]
    savePending()
  }

  const STATE_TEXT: Record<string, string> = {
    denied: 'The request was denied, so nothing was deleted.',
    expired: 'The request expired before it was approved, so nothing was deleted.',
  }
  /** Ask Aureon where each open request stands (approved elsewhere, denied, expired, failed). */
  async function checkPending(r: Repo) {
    const open = Object.entries(pending[r.id] ?? {}).filter(([, x]) => (x.state ?? 'waiting') === 'waiting')
    let gone = false
    for (const [name, x] of open) {
      try {
        const a = await approvalsService.get(x.approvalId)
        const cur = pending[r.id]?.[name]
        if (!cur) continue
        if (a.status === 'executed' || a.status === 'approved') gone = true
        else if (a.status === 'failed') Object.assign(cur, { state: 'failed', reason: a.reason })
        else if (a.status === 'invalidated') Object.assign(cur, { state: 'invalidated', reason: 'The branch changed after the request (new commits), so Aureon did nothing. Ask again.' })
        else if (a.status === 'denied' || a.status === 'expired') Object.assign(cur, { state: a.status, reason: STATE_TEXT[a.status] })
      } catch {
        /* can't read it now (offline, not an admin): leave it waiting */
      }
    }
    savePending()
    // done elsewhere: read the list again so the branch goes (Aureon's own cache clears on writes)
    if (gone) void load(r, true)
  }

  function entryOf(approvalId: string): [Repo | undefined, string, PendingDelete] | null {
    for (const [rid, m] of Object.entries(pending))
      for (const [name, x] of Object.entries(m)) if (x.approvalId === approvalId) return [repos.get(rid), name, x]
    return null
  }
  /** An approval decided (here or in the inbox): record what happened to that branch. */
  function settleApproval(approvalId: string, out: ApprovalOutcome, repo?: Repo) {
    const e = entryOf(approvalId)
    if (!e) return
    const [known, , x] = e
    const r = repo ?? known
    if (out.status === 'executed') {
      if (r) void load(r, true)
    } else if (out.status === 'failed' || out.status === 'invalidated') {
      Object.assign(x, { state: out.status, reason: out.reason })
      savePending()
    }
  }

  /**
   * Approve this delete here (the same approval as the inbox, password re-verified by Aureon and
   * never kept). Resolves with what happened; a refused password throws for the form to show.
   */
  const approving = ref<string | null>(null)
  async function approveDelete(r: Repo, name: string, password: string): Promise<ApprovalOutcome> {
    const x = pending[r.id]?.[name]
    if (!x) throw new Error('Nothing is waiting for this branch.')
    approving.value = name
    try {
      const out = await approvalsService.approve(x.approvalId, { password })
      settleApproval(x.approvalId, out, r)
      if (out.status === 'executed') ui.toast(`Deleted ${name}`, 'delete')
      else if (out.status === 'pending') ui.toast('Approval recorded · ' + out.reason, 'verified')
      else ui.toast(`${name} wasn’t deleted · ${out.reason}`, 'error')
      return out
    } finally {
      approving.value = null
    }
  }
  /** Approve every open delete in this repo with one password entry (stops at a refused password). */
  async function approveAll(r: Repo, password: string): Promise<{ done: number; failed: number }> {
    const names = Object.keys(pending[r.id] ?? {}).filter((n) => isPending(r, n))
    let done = 0
    let failed = 0
    bulk.value = { done: 0, total: names.length }
    try {
      for (const name of names) {
        const x = pending[r.id]?.[name]
        if (!x) continue
        // a wrong password throws here and stops the run: no repeated failed attempts
        const out = await approvalsService.approve(x.approvalId, { password })
        settleApproval(x.approvalId, out, r)
        if (out.status === 'executed') done++
        // not reported as done (failed, invalidated or unconfirmed) is never counted as deleted
        else if (out.status !== 'pending') failed++
        bulk.value = { done: done + failed, total: names.length }
      }
    } finally {
      bulk.value = null
    }
    if (failed) ui.toast(`Deleted ${done} · ${failed} didn’t happen (see the branches)`, 'error')
    else ui.toast(`Deleted ${done} branch${done === 1 ? '' : 'es'}`, 'delete')
    return { done, failed }
  }
  /** Withdraw an open request (denies it in Aureon), or clear a finished one. */
  async function withdraw(r: Repo, name: string) {
    const x = pending[r.id]?.[name]
    if (!x) return
    if ((x.state ?? 'waiting') === 'waiting') {
      try {
        await approvalsService.deny(x.approvalId, 'Withdrawn from the branch list')
      } catch (e) {
        const msg = refusal(e, 'Aureon didn’t accept that')
        // already decided elsewhere: find out what happened instead of guessing
        if (!/already decided/.test(msg)) return void ui.toast(msg, 'error')
        await checkPending(r)
        return
      }
      ui.toast(`Delete of ${name} withdrawn`, 'undo')
    }
    delete pending[r.id]![name]
    if (!Object.keys(pending[r.id]!).length) delete pending[r.id]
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

  /* ---------- delete in one step: request + approve with the password the person just typed ---------- */
  /**
   * Aureon gates every branch delete behind an approval that needs the password. The person
   * confirms once, with the password: the app files the request and approves it in the same
   * action (Aureon allows approving your own request), so the branch is deleted right away.
   * A refused password withdraws the request it just filed; nothing is left waiting.
   */
  async function deleteOne(r: Repo, name: string, password: string): Promise<ApprovalOutcome> {
    const g = await githubService.deleteBranch(r, name)
    // nothing is recorded while it is being confirmed: the branch only gets a marker when the
    // outcome needs one (not deleted, or another admin must approve)
    const mark = (x: PendingDelete) => {
      ;(pending[r.id] ??= {})[name] = x
      savePending()
    }
    try {
      const out = await approvalsService.approve(g.approvalId, { password })
      const base = { approvalId: g.approvalId, expiresAt: g.expiresAt }
      if (out.status === 'failed' || out.status === 'invalidated') mark({ ...base, state: out.status, reason: out.reason })
      // pending, or not reported as done: keep the request so the next check reads its real status
      else if (out.status === 'pending' || out.status === 'unconfirmed') mark(base)
      else if (pending[r.id]?.[name]) {
        // an older open request for this branch is moot now
        delete pending[r.id][name]
        if (!Object.keys(pending[r.id]).length) delete pending[r.id]
        savePending()
      }
      return out
    } catch (e) {
      // not approved (wrong password, not an admin…): take the request back
      await approvalsService.deny(g.approvalId, 'Not confirmed').catch(() => {})
      throw e
    }
  }
  /** Delete one branch now. Resolves with what happened; a refused password throws for the form. */
  async function deleteNow(r: Repo, name: string, password: string): Promise<ApprovalOutcome> {
    if (name === r.branch) throw new Error('The default branch can’t be deleted.')
    deleting.value = name
    try {
      const out = await deleteOne(r, name, password)
      void load(r, true)
      if (out.status === 'executed') ui.toast(`Deleted ${name}`, 'delete')
      else if (out.status === 'pending') ui.toast(`${name} needs another admin’s approval · ${out.reason}`, 'verified')
      else ui.toast(`${name} wasn’t deleted · ${out.reason}`, 'error')
      return out
    } finally {
      deleting.value = null
    }
  }
  /** Delete several branches now with one password (stops at a refused password). */
  async function deleteManyNow(r: Repo, names: string[], password: string): Promise<{ done: string[]; notDone: { name: string; why: string }[] }> {
    const todo = names.filter((n) => n !== r.branch)
    const done: string[] = []
    const notDone: { name: string; why: string }[] = []
    bulk.value = { done: 0, total: todo.length }
    try {
      for (const name of todo) {
        try {
          const out = await deleteOne(r, name, password)
          if (out.status === 'executed') done.push(name)
          else notDone.push({ name, why: out.reason })
        } catch (e) {
          const why = refusal(e, 'Aureon didn’t accept the delete')
          // a refused password stops the run: no repeated failed attempts (Aureon locks after a few)
          if ((e as { code?: string }).code?.startsWith('reauth') || (e as { code?: string }).code === 'too_many_reauth_failures') {
            if (!done.length) throw e
            notDone.push(...todo.slice(todo.indexOf(name)).map((n) => ({ name: n, why })))
            break
          }
          notDone.push({ name, why })
        }
        bulk.value = { done: done.length + notDone.length, total: todo.length }
      }
    } finally {
      bulk.value = null
      void load(r, true)
    }
    if (!notDone.length) ui.toast(`Deleted ${done.length} branch${done.length === 1 ? '' : 'es'}`, 'delete')
    else ui.toast(`Deleted ${done.length} · ${notDone.length} not deleted: ${notDone[0].why}`, 'error')
    return { done, notDone }
  }

  /* ---------- archive: hidden in this app, still on GitHub (synced setting) ---------- */
  const settings = useSettings()
  const archivedOf = (r: Repo): string[] => settings.s.ghArchived?.[r.id] ?? []
  function setArchived(r: Repo, name: string, on: boolean) {
    const cur = archivedOf(r)
    const next = on ? [...new Set([...cur, name])] : cur.filter((x) => x !== name)
    const all = { ...(settings.s.ghArchived ?? {}) }
    if (next.length) all[r.id] = next
    else delete all[r.id]
    settings.s.ghArchived = all
  }
  function archive(r: Repo, name: string) {
    if (name === r.branch) return
    setArchived(r, name, true)
    ui.toast(`Archived ${name} · hidden here, still on GitHub`, 'archive', () => setArchived(r, name, false))
  }
  function unarchive(r: Repo, name: string) {
    setArchived(r, name, false)
    ui.toast(`${name} is back in the list`, 'unarchive', () => setArchived(r, name, true))
  }

  return { deleteNow, deleteManyNow, archivedOf, archive, unarchive, byRepo, pending, deleting, approving, bulk, isPending, load, cancel, requestDelete, requestDeleteMany, checkPending, settleApproval, approveDelete, approveAll, withdraw }
})
