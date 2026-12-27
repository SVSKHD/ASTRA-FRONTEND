/** Jobs, conflicts and keys: what the Studio store does with Aureon's answers. */
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import { studioService as svc, type StudioJob } from '@/services/studio'
import { useStudio } from '../store'
import { assetOf, jobOf, projectOf } from './fixtures'

const conflict = () => new ApiError(409, 'The project is at revision 4; reload it.', 'revision_conflict')
let hidden = false
const setHidden = (v: boolean) => {
  hidden = v
  document.dispatchEvent(new Event('visibilitychange'))
}
beforeEach(() => {
  setActivePinia(createPinia())
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.spyOn(svc, 'jobs').mockResolvedValue([])
  vi.spyOn(svc, 'projects').mockResolvedValue({ items: [], next_cursor: null })
})
afterEach(() => {
  useStudio().reset()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('following a job', () => {
  const poll = (...answers: (StudioJob | Error)[]) => {
    const f = vi.spyOn(svc, 'job')
    answers.forEach((a) => (a instanceof Error ? f.mockRejectedValueOnce(a) : f.mockResolvedValueOnce(a)))
    return f.mockResolvedValue(answers.filter((a): a is StudioJob => !(a instanceof Error)).at(-1) ?? jobOf({ status: 'running' }))
  }
  it('asks every 2 seconds, after a minute every 10', async () => {
    vi.useFakeTimers()
    const f = poll(jobOf({ status: 'running' }))
    useStudio().track('motiondozze', jobOf())
    await vi.advanceTimersByTimeAsync(1999)
    expect(f).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(f).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(58_000)
    expect(f).toHaveBeenCalledTimes(30)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(f).toHaveBeenCalledTimes(33)
  })
  it('is silent while the page is hidden and asks at once when it is back', async () => {
    vi.useFakeTimers()
    const f = poll(jobOf({ status: 'running' }))
    useStudio().track('motiondozze', jobOf())
    setHidden(true)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(f).not.toHaveBeenCalled()
    setHidden(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(f).toHaveBeenCalledTimes(1)
  })
  it.each(['succeeded', 'failed', 'cancelled', 'needs_review'] as const)('stops at %s and starts nothing again', async (status) => {
    vi.useFakeTimers()
    const f = poll(jobOf({ status }))
    const again = vi.spyOn(svc, 'startImport')
    const st = useStudio()
    const done = vi.fn()
    st.track('motiondozze', jobOf(), done)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(f).toHaveBeenCalledTimes(1)
    expect(done).toHaveBeenCalledTimes(1)
    expect(again).not.toHaveBeenCalled()
    expect(st.jobs[jobOf().id].job.status).toBe(status)
  })
  it('survives a few lost answers, then says it lost sight of it', async () => {
    vi.useFakeTimers()
    const f = vi.spyOn(svc, 'job').mockRejectedValue(new TypeError('offline'))
    const st = useStudio()
    st.track('motiondozze', jobOf())
    await vi.advanceTimersByTimeAsync(14_000)
    expect(st.jobs[jobOf().id].lost).toBe(false)
    await vi.advanceTimersByTimeAsync(200_000)
    expect(st.jobs[jobOf().id].lost).toBe(true)
    expect(f).toHaveBeenCalledTimes(8)
  })
})

describe('title and caption', () => {
  async function opened() {
    const st = useStudio()
    const get = vi.spyOn(svc, 'project').mockResolvedValue(projectOf())
    await st.loadProject('motiondozze', 'p1')
    return { st, get, p: () => st.current! }
  }
  it('sends only what was changed, on the version it was changed from', async () => {
    const { st, get, p } = await opened()
    const save = vi.spyOn(svc, 'revise').mockResolvedValue({} as never)
    st.editText(p(), { title: 'Leg day 2' })
    get.mockResolvedValue(projectOf({ title: 'Leg day 2', current_revision: 4 }))
    await st.saveText(p())
    expect(save).toHaveBeenCalledWith('motiondozze', 'p1', { base_revision: 3, note: '', title: 'Leg day 2' })
    expect(st.draftOf(p())).toBeNull()
    expect(p().current_revision).toBe(4)
  })
  it('typing back to the saved text leaves nothing to save', async () => {
    const { st, p } = await opened()
    st.editText(p(), { title: 'x' })
    st.editText(p(), { title: 'Leg day' })
    expect(st.draftOf(p())).toBeNull()
  })
  it('a conflict overwrites nothing and loses nothing', async () => {
    const { st, get, p } = await opened()
    const save = vi.spyOn(svc, 'revise').mockRejectedValueOnce(conflict())
    st.editText(p(), { caption: 'Mine' })
    get.mockResolvedValue(projectOf({ title: 'Their title', caption: 'Theirs', current_revision: 4 }))
    await expect(st.saveText(p())).rejects.toMatchObject({ code: 'revision_conflict' })
    expect(save).toHaveBeenCalledTimes(1)
    expect(p().caption).toBe('Theirs')
    expect(st.draftOf(p())).toMatchObject({ base: 3, caption: 'Mine' })
    // the person puts the change on the newest version: the title they never touched stays theirs
    st.rebaseText(p())
    expect(st.draftOf(p())).toMatchObject({ base: 4, title: 'Their title', caption: 'Mine' })
    save.mockResolvedValue({} as never)
    await st.saveText(p())
    expect(save).toHaveBeenLastCalledWith('motiondozze', 'p1', { base_revision: 4, note: '', caption: 'Mine' })
  })
  it('a lost answer is a save when the project has the text', async () => {
    const { st, get, p } = await opened()
    vi.spyOn(svc, 'revise').mockRejectedValue(new TypeError('Failed to fetch'))
    st.editText(p(), { caption: 'Mine' })
    get.mockResolvedValue(projectOf({ caption: 'Mine', current_revision: 4 }))
    await expect(st.saveText(p())).resolves.toBe(true)
    expect(st.draftOf(p())).toBeNull()
  })
  it('a lost answer without the text stays unsaved', async () => {
    const { st, p } = await opened()
    vi.spyOn(svc, 'revise').mockRejectedValue(new TypeError('Failed to fetch'))
    st.editText(p(), { caption: 'Mine' })
    await expect(st.saveText(p())).rejects.toThrow()
    expect(st.draftOf(p())).toMatchObject({ base: 3, caption: 'Mine' })
  })
})

describe('import', () => {
  it('keeps its key while the outcome is unknown, and takes a new one after an answer', async () => {
    const st = useStudio()
    st.pickBrand('motiondozze')
    const send = vi.spyOn(svc, 'startImport').mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(jobOf({ status: 'failed' }))
    await expect(st.startImport('reel-1')).rejects.toThrow()
    await st.startImport('reel-1')
    await st.startImport('reel-1')
    const keys = send.mock.calls.map((c) => c[2])
    expect(keys[0]).toMatch(/^[A-Za-z0-9._:-]{8,120}$/)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })
})

describe('uploads in the store', () => {
  it('pause, go on, and the project shows the new file when the job is done', async () => {
    vi.useFakeTimers()
    const st = useStudio()
    const get = vi.spyOn(svc, 'project').mockResolvedValue(projectOf())
    await st.loadProject('motiondozze', 'p1')
    const file = { name: 'a.png', size: 8, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(4) }) } as unknown as File
    let have = 0
    const state = () => ({ id: 'u1', bytes: 8, offset: have, max_piece_bytes: 4 })
    const start = vi.spyOn(svc, 'startUpload').mockImplementation(async () => state())
    vi.spyOn(svc, 'upload').mockImplementation(async () => state())
    vi.spyOn(svc, 'completeUpload').mockResolvedValue(jobOf({ kind: 'asset', project_id: 'p1' }))
    vi.spyOn(svc, 'sendPiece').mockImplementation(async () => {
      have += 4
      if (have === 4) st.pauseUpload(st.uploads[0].key)
      return state()
    })
    await st.upload(projectOf(), file, 'image')
    expect(st.uploads[0]).toMatchObject({ state: 'paused', id: 'u1', offset: 4 })
    expect(st.unsaved).toBe(true)
    await st.resumeUpload(st.uploads[0].key)
    expect(st.uploads[0].state).toBe('done')
    expect(start).toHaveBeenCalledTimes(1)
    get.mockResolvedValue(projectOf({ assets: [assetOf(), assetOf({ id: 'up-u1', role: 'image' })] }))
    vi.spyOn(svc, 'job').mockResolvedValue(jobOf({ kind: 'asset', project_id: 'p1', status: 'succeeded', result: { asset_id: 'up-u1' } }))
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(st.current!.assets).toHaveLength(2)
  })
})
