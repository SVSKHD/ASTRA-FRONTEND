/**
 * One file to Studio in pieces. Studio's own offset is the only truth: after a lost answer or
 * `upload_offset` the upload is read again and goes on from there, so an interrupted upload never
 * starts over. A failed task can be run again with the same `id`.
 */
import { ApiError } from '@/api/client'
import { studioService, type StudioJob, type StudioUploadInput } from '@/services/studio'
import { isUnknownOutcome } from './format'

export interface UploadTask {
  brand: string
  project: string
  file: Pick<File, 'name' | 'size' | 'slice'>
  role: StudioUploadInput['role']
  license: string
  attribution: string
  /** Studio's upload, once it exists */
  id: string | null
  offset: number
}
export interface UploadHooks {
  progress?: (offset: number) => void
  signal?: AbortSignal
  /** test seam */
  wait?: (ms: number) => Promise<void>
}
export class FileReadError extends Error {
  constructor() {
    super('This file can’t be read any more. It may have been moved or changed. Choose it again.')
    this.name = 'FileReadError'
  }
}
/** tries without any progress before the upload stops and offers to go on later */
const MAX_MISSES = 5
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const goesOn = (e: unknown) => isUnknownOutcome(e) || (e instanceof ApiError && (e.code === 'upload_offset' || e.code === 'upload_busy' || e.status === 429))

/** Resolves with the job that checks the file, or null when the last answer got lost and the job has to be looked up. */
export async function runUpload(t: UploadTask, { progress, signal, wait = sleep }: UploadHooks = {}): Promise<StudioJob | null> {
  const { brand, project, file } = t
  const at = (offset: number) => {
    t.offset = offset
    progress?.(offset)
  }
  let piece = 1024 * 1024
  const read = async (id: string) => {
    const u = await studioService.upload(brand, project, id)
    if (u.bytes !== file.size || u.offset > u.bytes) throw new FileReadError()
    piece = u.max_piece_bytes
    at(u.offset)
  }

  signal?.throwIfAborted()
  if (t.id) await read(t.id)
  else {
    const u = await studioService.startUpload(brand, project, { filename: file.name, bytes: file.size, role: t.role, license: t.license, attribution: t.attribution })
    t.id = u.id
    piece = u.max_piece_bytes
    at(u.offset)
  }
  const id = t.id

  let misses = 0
  const recover = async (e: unknown) => {
    signal?.throwIfAborted()
    if (!goesOn(e) || ++misses > MAX_MISSES) throw e
    if (!(e instanceof ApiError && e.code === 'upload_offset')) await wait(Math.min(15_000, 1000 * 2 ** (misses - 1)))
    signal?.throwIfAborted()
    const before = t.offset
    try {
      await read(id)
    } catch (again) {
      // still offline: the next piece finds out
      if (!isUnknownOutcome(again)) throw again
    }
    if (t.offset > before) misses = 0
  }

  for (;;) {
    while (t.offset < file.size) {
      signal?.throwIfAborted()
      let bytes: ArrayBuffer
      try {
        bytes = await file.slice(t.offset, t.offset + piece).arrayBuffer()
      } catch {
        throw new FileReadError()
      }
      try {
        const u = await studioService.sendPiece(brand, project, id, t.offset, bytes, signal)
        misses = 0
        at(u.offset)
      } catch (e) {
        await recover(e)
      }
    }
    signal?.throwIfAborted()
    try {
      return await studioService.completeUpload(brand, project, id)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'upload_offset') {
        await recover(e)
        continue
      }
      if (!isUnknownOutcome(e)) throw e
      // Studio forgets the upload the moment it queues the job
      try {
        await read(id)
      } catch (gone) {
        if (gone instanceof ApiError && gone.code === 'upload_not_found') return null
      }
      throw e
    }
  }
}
