import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { githubService } from '@/services/github'
import { approvalsService, resultReason } from '@/services/approvals'
import { useUi } from '@/stores/ui'
import type { Repo } from '@/types'
import { useBranches } from './branchStore'

const repo = { id: 'r1', branch: 'main' } as unknown as Repo

describe('sending several branch deletes', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })
  it('each one becomes its own pending approval; the default branch is never sent', async () => {
    const del = vi.spyOn(githubService, 'deleteBranch').mockImplementation(async (_r, b) => ({ approvalId: 'ap-' + b, status: 'pending', expiresAt: '2999-01-01T00:00:00Z' }))
    const B = useBranches()
    const { sent, failed } = await B.requestDeleteMany(repo, ['a', 'main', 'b', 'c'])
    expect(del.mock.calls.map((c) => c[1]).sort()).toEqual(['a', 'b', 'c'])
    expect(sent.sort()).toEqual(['a', 'b', 'c'])
    expect(failed).toEqual([])
    expect(Object.keys(B.pending.r1).sort()).toEqual(['a', 'b', 'c'])
    expect(useUi().toastState?.msg).toBe('3 deletes are waiting for your approval')
  })
  it('a refused one is reported, never shown as pending', async () => {
    vi.spyOn(githubService, 'deleteBranch').mockImplementation(async (_r, b) => {
      if (b === 'b') throw Object.assign(new Error('Branch is protected'), { status: 403 })
      return { approvalId: 'ap-' + b, status: 'pending', expiresAt: '2999-01-01T00:00:00Z' }
    })
    const B = useBranches()
    const { sent, failed } = await B.requestDeleteMany(repo, ['a', 'b'])
    expect(sent).toEqual(['a'])
    expect(failed.map((f) => f.name)).toEqual(['b'])
    expect(B.isPending(repo, 'b')).toBe(false)
    expect(useUi().toastState?.msg).toMatch(/^1 sent for approval · 1 refused/)
  })
})

describe('approving branch deletes in the pane', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })
  const request = async () => {
    vi.spyOn(githubService, 'deleteBranch').mockResolvedValue({ approvalId: 'ap1', status: 'pending', expiresAt: '2999-01-01T00:00:00Z' })
    vi.spyOn(githubService, 'branches').mockResolvedValue([])
    vi.spyOn(githubService, 'branchCommits').mockResolvedValue([])
    const B = useBranches()
    await B.requestDelete(repo, 'feat')
    return B
  }
  it('executed: deleted, the list is read again', async () => {
    const B = await request()
    vi.spyOn(approvalsService, 'approve').mockResolvedValue({ status: 'executed', reason: '' })
    const out = await B.approveDelete(repo, 'feat', 'pw')
    expect(out.status).toBe('executed')
    expect(githubService.branches).toHaveBeenCalled()
    expect(useUi().toastState?.msg).toMatch(/Deleted feat|feat was deleted/)
  })
  it('failed after approval: kept, marked not deleted with the reason (never shown as done)', async () => {
    const B = await request()
    vi.spyOn(approvalsService, 'approve').mockResolvedValue({ status: 'failed', reason: 'GitHub refused' })
    await B.approveDelete(repo, 'feat', 'pw')
    expect(B.pending.r1.feat).toMatchObject({ state: 'failed', reason: 'GitHub refused' })
    expect(B.isPending(repo, 'feat')).toBe(false)
    expect(useUi().toastState?.msg).toMatch(/wasn’t deleted/)
  })
  it('a wrong password throws and leaves it waiting', async () => {
    const B = await request()
    vi.spyOn(approvalsService, 'approve').mockRejectedValue(Object.assign(new Error('password not accepted'), { code: 'reauth_failed' }))
    await expect(B.approveDelete(repo, 'feat', 'nope')).rejects.toThrow()
    expect(B.isPending(repo, 'feat')).toBe(true)
  })
  it('denied or expired elsewhere: shown on the next check, not dropped silently', async () => {
    const B = await request()
    vi.spyOn(approvalsService, 'get').mockResolvedValue({ status: 'denied', reason: '', expiresAt: '2999-01-01T00:00:00Z' })
    await B.checkPending(repo)
    expect(B.pending.r1.feat.state).toBe('denied')
  })
  it('withdraw denies the request in Aureon and clears it', async () => {
    const B = await request()
    const deny = vi.spyOn(approvalsService, 'deny').mockResolvedValue()
    await B.withdraw(repo, 'feat')
    expect(deny).toHaveBeenCalledWith('ap1', expect.any(String))
    expect(B.pending.r1).toBeUndefined()
  })
  it('archive hides a branch here only, with Undo; the default branch never', () => {
    const B = useBranches()
    B.archive(repo, 'feat')
    B.archive(repo, 'main')
    expect(B.archivedOf(repo)).toEqual(['feat'])
    ;(useUi().toastState?.undo as () => void)()
    expect(B.archivedOf(repo)).toEqual([])
  })
})

describe('approval outcomes', () => {
  it('reads Aureon’s failure record in words', () => {
    expect(resultReason({ error: 'github_error: Resource not accessible by integration', code: 'github_error', http_status: 403 })).toMatch(/Contents: write/)
    expect(resultReason({ error: 'github_error: Reference does not exist', http_status: 422 })).toMatch(/no longer exists/)
    expect(resultReason(null)).toMatch(/without a reason/)
  })
})

describe('delete in one step (confirm with the password)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.spyOn(githubService, 'deleteBranch').mockImplementation(async (_r, b) => ({ approvalId: 'ap-' + b, status: 'pending', expiresAt: '2999-01-01T00:00:00Z' }))
    vi.spyOn(githubService, 'branches').mockResolvedValue([])
    vi.spyOn(githubService, 'branchCommits').mockResolvedValue([])
  })
  it('requests and approves in one go: deleted, nothing left open', async () => {
    const approve = vi.spyOn(approvalsService, 'approve').mockResolvedValue({ status: 'executed', reason: '' })
    const B = useBranches()
    const out = await B.deleteNow(repo, 'feat', 'pw')
    expect(out.status).toBe('executed')
    expect(approve).toHaveBeenCalledWith('ap-feat', { password: 'pw' })
    expect(B.isPending(repo, 'feat')).toBe(false)
  })
  it('an answer that doesn’t say it ran is kept open for the next check, never shown as deleted', async () => {
    vi.spyOn(approvalsService, 'approve').mockResolvedValue({ status: 'unconfirmed', reason: 'reported as approved' })
    // the branch still exists on GitHub, so the open request stays
    vi.spyOn(githubService, 'branches').mockResolvedValue([{ name: 'feat' }] as never)
    vi.spyOn(approvalsService, 'get').mockResolvedValue({ status: 'approved', reason: '', expiresAt: '2999-01-01T00:00:00Z' })
    const B = useBranches()
    const out = await B.deleteNow(repo, 'feat', 'pw')
    expect(out.status).toBe('unconfirmed')
    expect(B.isPending(repo, 'feat')).toBe(true)
    expect(useUi().toastState?.msg).toMatch(/wasn’t deleted/)
  })
  it('a wrong password takes the filed request back and throws for the form', async () => {
    vi.spyOn(approvalsService, 'approve').mockRejectedValue(Object.assign(new Error('password not accepted'), { code: 'reauth_failed' }))
    const deny = vi.spyOn(approvalsService, 'deny').mockResolvedValue()
    const B = useBranches()
    await expect(B.deleteNow(repo, 'feat', 'nope')).rejects.toThrow()
    expect(deny).toHaveBeenCalledWith('ap-feat', expect.any(String))
    expect(B.pending.r1).toBeUndefined()
  })
  it('several with one password; a wrong password stops at once', async () => {
    vi.spyOn(approvalsService, 'approve').mockResolvedValue({ status: 'executed', reason: '' })
    const B = useBranches()
    const r = await B.deleteManyNow(repo, ['a', 'main', 'b'], 'pw')
    expect(r.done).toEqual(['a', 'b'])
    expect(useUi().toastState?.msg).toBe('Deleted 2 branches')
    vi.spyOn(approvalsService, 'approve').mockRejectedValue(Object.assign(new Error('password not accepted'), { code: 'reauth_failed' }))
    vi.spyOn(approvalsService, 'deny').mockResolvedValue()
    await expect(B.deleteManyNow(repo, ['c', 'd'], 'nope')).rejects.toThrow()
    expect(approvalsService.approve).toHaveBeenCalledTimes(1)
  })
})
