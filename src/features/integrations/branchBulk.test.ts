import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { githubService } from '@/services/github'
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
