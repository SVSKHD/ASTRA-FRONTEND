/** Uploads against a Studio that keeps the bytes it was sent: whatever happens, the file arrives whole and once. */
import { ApiError } from '@/api/client'
import { studioService as svc } from '@/services/studio'
import { FileReadError, runUpload, type UploadTask } from '../upload'
import { jobOf, uploadOf } from './fixtures'

const TEXT = '0123456789'
const fileOf = (text = TEXT) => {
  const all = new TextEncoder().encode(text)
  return { name: 'a.png', size: all.length, slice: (a = 0, b = all.length) => ({ arrayBuffer: async () => all.slice(a, b).buffer }) as Blob }
}
const taskOf = (x: Partial<UploadTask> = {}): UploadTask => ({ brand: 'motiondozze', project: 'p1', file: fileOf(), role: 'image', license: '', attribution: '', id: null, offset: 0, ...x })
const wait = async () => {}

function studio() {
  const got: number[] = []
  const state = () => uploadOf({ offset: got.length })
  const start = vi.spyOn(svc, 'startUpload').mockImplementation(async () => state())
  const get = vi.spyOn(svc, 'upload').mockImplementation(async () => state())
  const take = async (_b: string, _p: string, _u: string, offset: number, piece: ArrayBuffer) => {
    if (offset !== got.length) throw new ApiError(409, `Continue at byte ${got.length}.`, 'upload_offset')
    got.push(...new Uint8Array(piece))
    return state()
  }
  const put = vi.spyOn(svc, 'sendPiece').mockImplementation(take)
  const complete = vi.spyOn(svc, 'completeUpload').mockImplementation(async () => jobOf({ kind: 'asset' }))
  return { got, start, get, put, complete, take, text: () => new TextDecoder().decode(new Uint8Array(got)) }
}
afterEach(() => vi.restoreAllMocks())

describe('uploading', () => {
  it('sends pieces of the size Studio allows, then completes', async () => {
    const s = studio()
    const seen: number[] = []
    const job = await runUpload(taskOf(), { wait, progress: (n) => seen.push(n) })
    expect(job?.kind).toBe('asset')
    expect(s.start).toHaveBeenCalledWith('motiondozze', 'p1', { filename: 'a.png', bytes: 10, role: 'image', license: '', attribution: '' })
    expect(s.put.mock.calls.map((c) => c[3])).toEqual([0, 4, 8])
    expect(seen).toEqual([0, 4, 8, 10])
    expect(s.text()).toBe(TEXT)
  })
  it('goes on from Studio’s offset when an answer got lost', async () => {
    const s = studio()
    // the piece arrives, the answer doesn't
    s.put.mockImplementationOnce(async (...a) => {
      await s.take(...(a as unknown as Parameters<typeof s.take>))
      throw new TypeError('Failed to fetch')
    })
    await runUpload(taskOf(), { wait })
    expect(s.get).toHaveBeenCalledTimes(1)
    expect(s.put.mock.calls.map((c) => c[3])).toEqual([0, 4, 8])
    expect(s.text()).toBe(TEXT)
  })
  it('upload_offset: reads the upload and continues there', async () => {
    const s = studio()
    s.got.push(...new TextEncoder().encode(TEXT.slice(0, 6)))
    s.start.mockResolvedValue(uploadOf({ offset: 0 }))
    await runUpload(taskOf(), { wait })
    expect(s.put.mock.calls.map((c) => c[3])).toEqual([0, 6])
    expect(s.text()).toBe(TEXT)
  })
  it('stops after repeated failures and can be run again without starting over', async () => {
    const s = studio()
    const t = taskOf()
    s.put.mockImplementationOnce(s.take as never).mockRejectedValue(new TypeError('offline'))
    await expect(runUpload(t, { wait })).rejects.toThrow('offline')
    expect([t.id, t.offset]).toEqual([uploadOf().id, 4])
    s.put.mockReset().mockImplementation(s.take as never)
    await runUpload(t, { wait })
    expect(s.start).toHaveBeenCalledTimes(1)
    expect(s.put.mock.calls.map((c) => c[3])).toEqual([4, 8])
    expect(s.text()).toBe(TEXT)
  })
  it('a refusal ends it at once', async () => {
    const s = studio()
    s.put.mockRejectedValue(new ApiError(507, 'The piece could not be written.', 'storage_low'))
    await expect(runUpload(taskOf(), { wait })).rejects.toMatchObject({ code: 'storage_low' })
    expect(s.put).toHaveBeenCalledTimes(1)
  })
  it('never mixes two files into one upload', async () => {
    studio()
    await expect(runUpload(taskOf({ id: 'f'.repeat(32), file: fileOf('other length!') }), { wait })).rejects.toBeInstanceOf(FileReadError)
  })
  it('a lost answer to the last step: the job exists, nothing is sent again', async () => {
    const s = studio()
    s.complete.mockRejectedValue(new TypeError('Failed to fetch'))
    s.get.mockRejectedValue(new ApiError(404, 'gone', 'upload_not_found'))
    expect(await runUpload(taskOf(), { wait })).toBeNull()
    expect(s.complete).toHaveBeenCalledTimes(1)
  })
  it('pausing stops between pieces', async () => {
    const s = studio()
    const stop = new AbortController()
    await expect(runUpload(taskOf(), { wait, signal: stop.signal, progress: (n) => n === 4 && stop.abort() })).rejects.toBeTruthy()
    expect(s.put).toHaveBeenCalledTimes(1)
  })
})
