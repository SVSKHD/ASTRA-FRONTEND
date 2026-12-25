/** Pure display rules for Storage. A null value reads "unknown", never 0. */
import { fmtBytes, UNKNOWN } from '@/features/runtime/format'
import { fmtStamp, toISO, hm } from '@/lib/date'
import type { AgentState, DiskId, OperationState, StorageAction, StorageConfig, StorageHistoryPoint, StorageItem, StorageOperation } from '@/services/storage.types'

export { fmtBytes, UNKNOWN }

export const DISK_LABEL: Record<DiskId, string> = { ssd: 'SSD', hdd: 'HDD' }
export const diskLabel = (d: DiskId | null | undefined) => (d ? DISK_LABEL[d] ?? String(d) : UNKNOWN)

/** Every category the contract names, so the row stays put while a filter is on. */
export const CATEGORIES: { id: string; label: string; icon: string }[] = [
  { id: 'images', label: 'Images', icon: 'image' },
  { id: 'videos', label: 'Videos', icon: 'movie' },
  { id: 'audio', label: 'Audio', icon: 'music_note' },
  { id: 'aquakart', label: 'Aquakart', icon: 'water_drop' },
  { id: 'spasta_studio', label: 'Spasta Studio', icon: 'palette' },
  { id: 'ai_assets', label: 'AI assets', icon: 'auto_awesome' },
  { id: 'models', label: 'Models', icon: 'neurology' },
  { id: 'backups', label: 'Backups', icon: 'backup' },
  { id: 'jenkins', label: 'Jenkins', icon: 'build' },
  { id: 'temp', label: 'Temporary', icon: 'timelapse' },
  { id: 'docker_images', label: 'Docker images', icon: 'deployed_code' },
  { id: 'docker_containers', label: 'Containers', icon: 'package_2' },
  { id: 'docker_volumes', label: 'Volumes', icon: 'database' },
  { id: 'other', label: 'Other', icon: 'folder' },
]
export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id

const KIND_ICON: Record<string, string> = { dir: 'folder', image: 'deployed_code', container: 'package_2', volume: 'database', file: 'draft' }
const PREVIEW_ICON: Record<string, string> = { image: 'image', video: 'movie', audio: 'music_note', text: 'description' }
export const itemIcon = (i: Pick<StorageItem, 'kind' | 'preview'>) => (i.preview && PREVIEW_ICON[i.preview]) || KIND_ICON[i.kind] || 'draft'

export interface ActionMeta {
  label: string
  icon: string
  /** dialog title */
  title: (n: number) => string
  /** button that runs it */
  go: string
  danger: boolean
  done: string
}
const things = (n: number) => (n === 1 ? 'this item' : `${n} items`)
export const ACTION: Record<StorageAction, ActionMeta> = {
  trash: { label: 'Move to trash', icon: 'delete', title: (n) => `Move ${things(n)} to trash?`, go: 'Move to trash', danger: true, done: 'Moved to trash' },
  move: { label: 'Move to other disk', icon: 'drive_file_move', title: (n) => `Move ${things(n)} to the other disk?`, go: 'Move', danger: false, done: 'Moved' },
  remove_image: { label: 'Remove image', icon: 'delete_forever', title: (n) => (n === 1 ? 'Remove this Docker image?' : `Remove ${n} Docker images?`), go: 'Remove', danger: true, done: 'Images removed' },
  restore: { label: 'Restore', icon: 'restore_from_trash', title: (n) => `Restore ${things(n)}?`, go: 'Restore', danger: false, done: 'Restored' },
  purge: { label: 'Delete for good', icon: 'delete_forever', title: (n) => `Delete ${things(n)} for good?`, go: 'Delete for good', danger: true, done: 'Deleted' },
}

export const OP_STATE: Record<OperationState, { label: string; color: string; icon: string }> = {
  queued: { label: 'Waiting', color: 'var(--text2)', icon: 'schedule' },
  running: { label: 'Running', color: 'var(--accent)', icon: 'progress_activity' },
  done: { label: 'Done', color: 'var(--ok)', icon: 'check_circle' },
  partial: { label: 'Partly done', color: 'var(--warn)', icon: 'error' },
  failed: { label: 'Failed', color: 'var(--bad)', icon: 'cancel' },
}
export const isFinished = (o: Pick<StorageOperation, 'state'>) => o.state === 'done' || o.state === 'partial' || o.state === 'failed'
/** Actual space freed: not measured yet while it runs, unknown when Aureon has no number. */
export const actualText = (o: StorageOperation) => (o.actual_bytes == null && !isFinished(o) ? 'not finished' : fmtBytes(o.actual_bytes))

/** Local date and time of an ISO timestamp, or "unknown". */
export function fmtAt(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? fmtStamp(`${toISO(d)}T${hm(d)}`) : UNKNOWN
}
export function fmtAge(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return UNKNOWN
  const m = Math.round(seconds / 60)
  if (m < 1) return 'less than a minute'
  if (m < 60) return `${m} min`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`
}

/** Plain text about the host agent; null when all is well. */
export function agentNote(state: AgentState, age: number | null): string | null {
  if (state === 'missing') return 'The storage agent isn’t running on the server. There is no scan to show, and nothing can be changed.'
  if (state === 'stale') return age == null ? 'The last scan is old. These numbers may be out of date.' : `The last scan was ${fmtAge(age)} ago. These numbers may be out of date.`
  return null
}

const GIB = 1024 ** 3
/** One disk's measured growth, oldest first. Long histories are sampled (real points only, ends kept). */
export function historyPoints(history: StorageHistoryPoint[], disk: DiskId, max = 40) {
  const all = history
    .filter((h) => h.disk === disk && typeof h.used_bytes === 'number' && !Number.isNaN(Date.parse(h.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const step = (all.length - 1) / (max - 1)
  const picked = all.length <= max ? all : Array.from({ length: max }, (_, i) => all[Math.round(i * step)])
  return picked.map((h) => {
    const d = new Date(h.at)
    return {
      label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      value: Math.round((h.used_bytes! / GIB) * 10) / 10,
      tip: `${fmtAt(h.at)}: ${fmtBytes(h.used_bytes)} used`,
    }
  })
}

/** The contract's limits; null when the settings can be saved. */
export function configError(c: Record<keyof StorageConfig, number>): string | null {
  const whole = (n: unknown) => typeof n === 'number' && Number.isInteger(n)
  if (!whole(c.warn_percent) || c.warn_percent < 50 || c.warn_percent > 98) return 'Warning must be a whole number from 50 to 98.'
  if (!whole(c.critical_percent) || c.critical_percent <= c.warn_percent || c.critical_percent > 99) return 'Critical must be above the warning level and at most 99.'
  if (!whole(c.retention_days) || c.retention_days < 1 || c.retention_days > 365) return 'Trash must be kept for 1 to 365 days.'
  return null
}

/** Actions every one of these items supports. */
export function commonActions(items: Pick<StorageItem, 'actions' | 'protected'>[]) {
  if (!items.length || items.some((i) => i.protected)) return []
  return items[0].actions.filter((a) => items.every((i) => i.actions.includes(a)))
}
export const selectable = (i: Pick<StorageItem, 'actions' | 'protected'>) => !i.protected && i.actions.length > 0
