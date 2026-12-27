/** Words and numbers of the Studio screens. A value Studio does not know reads "not known", never 0. */
import { ApiError } from '@/api/client'
import type { StudioAsset, StudioCapability, StudioJob, StudioUploadRole } from '@/services/studio'

export const NOT_KNOWN = 'not known'

export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return NOT_KNOWN
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${i && n < 100 ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}
/** Studio's times are UTC; people see their own clock. */
export function fmtTime(iso: string | null | undefined): string {
  const at = iso ? new Date(iso) : null
  return at && !Number.isNaN(+at) ? at.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : NOT_KNOWN
}
export const shortHash = (h: string | null | undefined) => (h ? h.slice(0, 12) : NOT_KNOWN)

/** "1080 × 1920 · 28.4 s" from the measured facts, only what was measured. */
export function fmtMedia(a: Pick<StudioAsset, 'media'>): string {
  const m = a.media ?? {}
  const out: string[] = []
  if (typeof m.width === 'number' && typeof m.height === 'number') out.push(`${m.width} × ${m.height}`)
  if (typeof m.seconds === 'number') out.push(`${m.seconds.toFixed(1)} s`)
  return out.join(' · ')
}

export const CAPABILITY: Record<StudioCapability, { label: string; what: string }> = {
  view: { label: 'View', what: 'See projects and play videos' },
  edit: { label: 'Edit', what: 'Create, import, upload and change' },
  approve: { label: 'Approve', what: 'Approve a version for posting' },
  publish: { label: 'Publish', what: 'Schedule and cancel posts' },
  connect: { label: 'Connect', what: 'Connect social accounts' },
}

const JOB_KIND: Record<string, string> = { import: 'Import', asset: 'File check', render: 'Export', creative: 'AI work', image: 'Picture', qa: 'Quality check', template: 'Template', part: 'Scene' }
export const jobKind = (j: Pick<StudioJob, 'kind'>) => JOB_KIND[j.kind] ?? j.kind.replaceAll('_', ' ')
export const JOB_STATUS: Record<StudioJob['status'], { label: string; icon: string; color: string }> = {
  queued: { label: 'Waiting', icon: 'schedule', color: 'var(--text2)' },
  running: { label: 'Working', icon: 'progress_activity', color: 'var(--accent)' },
  succeeded: { label: 'Done', icon: 'check_circle', color: 'var(--ok)' },
  failed: { label: 'Failed', icon: 'error', color: 'var(--bad)' },
  cancelled: { label: 'Cancelled', icon: 'cancel', color: 'var(--text2)' },
  needs_review: { label: 'Outcome not known', icon: 'help', color: 'var(--warn)' },
}
export const isJobOpen = (j: Pick<StudioJob, 'status'>) => j.status === 'queued' || j.status === 'running'

export const ROLES: { value: StudioUploadRole; label: string; accept: string }[] = [
  { value: 'cover', label: 'Cover picture', accept: '.jpg,.jpeg,.png,.webp' },
  { value: 'image', label: 'Picture', accept: '.jpg,.jpeg,.png,.webp' },
  { value: 'scene', label: 'Scene (video or picture)', accept: '.mp4,.webm,.mov,.jpg,.jpeg,.png,.webp' },
  { value: 'narration', label: 'Narration', accept: '.mp3,.wav,.m4a,.ogg,.aac' },
  { value: 'music', label: 'Music', accept: '.mp3,.wav,.m4a,.ogg,.aac' },
  { value: 'sound_effect', label: 'Sound effect', accept: '.mp3,.wav,.m4a,.ogg,.aac' },
  { value: 'caption', label: 'Subtitles', accept: '.srt,.txt,.json' },
  { value: 'source', label: 'Source file', accept: '' },
  { value: 'other', label: 'Other', accept: '' },
]
const ROLE_LABEL: Record<string, string> = { ...Object.fromEntries(ROLES.map((r) => [r.value, r.label])), original_video: 'Original video', export: 'Export', proxy: 'Preview copy' }
export const roleLabel = (r: string) => ROLE_LABEL[r] ?? r.replaceAll('_', ' ')

/** What to tell the person. Anything that is not Aureon's own answer means nobody heard back. */
export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Aureon did not answer.')
export const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : undefined)
/** No answer, or a gateway's: the write may have happened. */
export const isUnknownOutcome = (e: unknown) => !(e instanceof ApiError) || e.status === 502 || (e.status === 503 && !e.code) || e.status === 504

/** One key per action of a person; retries of that action keep it. */
export const actionKey = () => `astra-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`
