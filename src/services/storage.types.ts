/** Storage Manager shapes, exactly as docs/storage-api.md. Bytes and ISO-8601 UTC; null = unknown. */
export type DiskId = 'ssd' | 'hdd'
export type AgentState = 'ok' | 'stale' | 'missing'
export type StorageAction = 'trash' | 'move' | 'remove_image' | 'restore' | 'purge'
export type ItemAction = 'trash' | 'move' | 'remove_image'
export type ItemKind = 'file' | 'dir' | 'image' | 'container' | 'volume'
export type PreviewKind = 'image' | 'video' | 'audio' | 'text'

export interface StorageAgent {
  state: AgentState
  generated_at: string | null
  age_seconds: number | null
}
export interface StorageDisk {
  id: DiskId
  label: string
  mount: string
  total_bytes: number | null
  used_bytes: number | null
  available_bytes: number | null
  reserved_bytes: number | null
  percent: number | null
  health: 'ok' | 'failing' | null
}
export interface StorageConsumer {
  id: string
  label: string
  service: string | null
  disk: DiskId
  category: string
  bytes: number | null
  protected: boolean
  note: string | null
}
export interface StorageConfig {
  warn_percent: number
  critical_percent: number
  retention_days: number
}
export interface StorageDocker {
  images_bytes: number | null
  build_cache_bytes: number | null
  volumes_bytes: number | null
  containers_bytes: number | null
}
export interface StorageHistoryPoint {
  at: string
  disk: DiskId
  used_bytes: number | null
}
export interface StorageAlert {
  disk: DiskId
  level: 'warning' | 'critical'
  message: string
}
export interface StorageOverview {
  agent: StorageAgent
  disks: StorageDisk[]
  consumers: StorageConsumer[]
  history: StorageHistoryPoint[]
  alerts: StorageAlert[]
  config: StorageConfig
  docker: StorageDocker | null
}

export interface StorageItem {
  id: string
  name: string
  path: string
  root: string
  disk: DiskId
  category: string
  service: string | null
  kind: ItemKind
  bytes: number | null
  modified_at: string | null
  media_type: string | null
  preview: PreviewKind | null
  protected: boolean
  protect_reason: string | null
  actions: ItemAction[]
  detail: string | null
  /** a folder that can be opened: its path inside `root` ("" is the library itself) */
  folder?: string | null
  /** files below a folder */
  files?: number | null
}
export interface StorageFolderPage {
  root: string | null
  /** the library's name */
  label: string | null
  path: string
  current: StorageItem | null
  folders: StorageItem[]
  items: StorageItem[]
  /** files directly in this folder */
  total: number
  shortcuts: { label: string; root: string; path: string }[]
  truncated: boolean
}
export interface StorageCategory {
  id: string
  label: string
  count: number
  bytes: number | null
}
export interface StorageItemsPage {
  items: StorageItem[]
  total: number
  total_bytes: number | null
  /** the scan hit its file limit: the list is not complete */
  truncated: boolean
  categories: StorageCategory[]
}
export interface StorageItemsQuery {
  q?: string
  category?: string
  disk?: DiskId
  root?: string
  service?: string
  state?: 'eligible' | 'protected'
  unused_days?: number
  min_bytes?: number
  sort?: 'size' | 'modified' | 'name'
  order?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

export interface StorageDuplicateGroup {
  sha256: string
  bytes: number | null
  wasted_bytes: number | null
  items: StorageItem[]
}
export interface StorageDuplicates {
  groups: StorageDuplicateGroup[]
  scanned_at: string | null
  partial: boolean
}

export interface StoragePlanItem {
  id: string
  name: string
  path: string
  bytes: number | null
  ok: boolean
  reason: string | null
}
export interface StoragePlan {
  plan_id: string
  action: StorageAction
  expires_at: string
  items: StoragePlanItem[]
  ok_count: number
  blocked_count: number
  estimated_bytes: number | null
  estimated_disk: DiskId | null
  affected_services: string[]
  warnings: string[]
  reversible: boolean
  needs_password: true
}

export type OperationState = 'queued' | 'running' | 'done' | 'partial' | 'failed'
export interface StorageOperationItem {
  id: string
  name: string
  path: string
  state: 'queued' | 'done' | 'skipped' | 'failed'
  message: string | null
}
export interface StorageOperation {
  id: string
  action: StorageAction
  state: OperationState
  requested_by: string | null
  created_at: string
  finished_at: string | null
  estimated_bytes: number | null
  actual_bytes: number | null
  items: StorageOperationItem[]
}

export interface StorageTrashItem {
  id: string
  name: string
  original_path: string
  disk: DiskId
  bytes: number | null
  deleted_at: string
  expires_at: string | null
  expired: boolean
  deleted_by: string | null
}
export interface StorageTrash {
  items: StorageTrashItem[]
  total_bytes: number | null
  retention_days: number
}
