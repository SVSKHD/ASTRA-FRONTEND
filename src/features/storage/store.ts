import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { idle, isEmptyList, load, loading, type LoadState } from '@/features/observatory/contracts'
import { storageService } from '@/services/storage'
import type { StorageAction, StorageConfig, StorageDuplicates, StorageOperation, StorageOverview, StorageTrash } from '@/services/storage.types'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { ACTION, isFinished } from './format'

export type StorageSection = 'overview' | 'folders' | 'library' | 'cleanup'
export type CleanupSection = 'large' | 'unused' | 'duplicates' | 'images' | 'trash' | 'history'

const POLL_MS = 1500
const POLL_MAX_MS = 6000
/** after this many unanswered polls in a row the app stops asking and says so */
const POLL_GIVE_UP = 8

export const useStorage = defineStore('storage', () => {
  const ui = useUi()
  const section = ref<StorageSection>('overview')
  const cleanup = ref<CleanupSection>('large')
  /** opens the library on one service (from the overview) */
  const presetService = ref('')
  /** the open folder; null shows the libraries */
  const folder = ref<{ root: string; path: string } | null>(null)

  const overview = ref<LoadState<StorageOverview>>(idle())
  const duplicates = ref<LoadState<StorageDuplicates>>(idle())
  const trash = ref<LoadState<StorageTrash>>(idle())
  const operations = ref<LoadState<StorageOperation[]>>(idle())
  /** goes up when an operation ends or on refresh, so open lists read again */
  const rev = ref(0)

  const data = computed(() => (overview.value.status === 'ready' ? overview.value.data : null))
  const errorCode = computed(() => (overview.value.status === 'error' ? overview.value.apiCode ?? overview.value.code : null))
  /** the server the app talks to has no storage routes yet */
  const needsUpdate = computed(() => errorCode.value === 'needs_update')
  const notConnected = computed(() => errorCode.value === 'not_connected')
  const forbidden = computed(() => overview.value.status === 'error' && overview.value.httpStatus === 403)
  const services = computed(() => [...new Set((data.value?.consumers ?? []).map((c) => c.service).filter((s): s is string => !!s))].sort())

  /** Reads keep what is on screen while they refresh; the newest answer wins. */
  function reader<T>(state: { value: LoadState<T> }, read: () => Promise<T>, isEmpty?: (d: T) => boolean) {
    let turn = 0
    return async () => {
      const mine = ++turn
      if (state.value.status !== 'ready') state.value = loading()
      const next = await load(read, isEmpty)
      if (mine === turn) state.value = next
    }
  }
  const loadOverview = reader<StorageOverview>(overview as { value: LoadState<StorageOverview> }, () => storageService.overview())
  const loadDuplicates = reader<StorageDuplicates>(duplicates as { value: LoadState<StorageDuplicates> }, () => storageService.duplicates())
  const loadTrash = reader<StorageTrash>(trash as { value: LoadState<StorageTrash> }, () => storageService.trash(), isEmptyList)
  const loadOperations = reader<StorageOperation[]>(operations as { value: LoadState<StorageOperation[]> }, () => storageService.operations(50), isEmptyList)

  async function saveConfig(c: StorageConfig) {
    const saved = await storageService.saveConfig(c)
    if (overview.value.status === 'ready') overview.value = { status: 'ready', data: { ...overview.value.data, config: saved } }
    // alert levels depend on the thresholds
    void loadOverview()
    return saved
  }

  // --- operations in progress -------------------------------------------------------------------
  const live = ref<Record<string, StorageOperation>>({})
  /** operations the app stopped hearing about; the history has the outcome */
  const lost = ref<Record<string, true>>({})
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  function finish(o: StorageOperation) {
    rev.value++
    void loadOverview()
    // the dialog shows the result itself while it is open
    if (!ui.isOpen('storageAction')) ui.toast(o.state === 'done' ? ACTION[o.action].done : `${ACTION[o.action].label}: ${o.state === 'partial' ? 'partly done' : 'failed'}`, o.state === 'done' ? 'check_circle' : 'error')
  }
  /** Follow an operation until it ends, also after its dialog is closed. */
  function track(first: StorageOperation) {
    live.value = { ...live.value, [first.id]: first }
    if (isFinished(first)) return finish(first)
    let wait = POLL_MS
    let misses = 0
    const again = () => timers.set(first.id, setTimeout(poll, wait))
    async function poll() {
      try {
        const o = await storageService.operation(first.id)
        if (!timers.has(first.id)) return
        misses = 0
        live.value = { ...live.value, [o.id]: o }
        if (isFinished(o)) {
          timers.delete(first.id)
          return finish(o)
        }
      } catch (e) {
        if (!timers.has(first.id)) return
        const gone = e instanceof ApiError && [401, 403, 404].includes(e.status)
        if (gone || ++misses >= POLL_GIVE_UP) {
          timers.delete(first.id)
          lost.value = { ...lost.value, [first.id]: true }
          return
        }
      }
      wait = Math.min(POLL_MAX_MS, Math.round(wait * 1.25))
      again()
    }
    again()
  }
  function stopTracking() {
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
  }

  /** The refresh button: the overview and whichever list is open. */
  function refresh() {
    rev.value++
    void loadOverview()
  }

  /** The only way any screen starts a change: the dialog plans it, explains it and asks for the password. */
  function request(action: StorageAction, ids: string[]) {
    if (ids.length) ui.open('storageAction', { action, ids: [...ids] })
  }
  function openLibrary(service: string) {
    presetService.value = service
    section.value = 'library'
  }
  function openHistory() {
    section.value = 'cleanup'
    cleanup.value = 'history'
  }
  function reset() {
    stopTracking()
    section.value = 'overview'
    cleanup.value = 'large'
    presetService.value = ''
    folder.value = null
    live.value = {}
    lost.value = {}
    overview.value = idle()
    duplicates.value = idle()
    trash.value = idle()
    operations.value = idle()
  }

  // nothing of one account stays for the next
  const auth = useAuth()
  watch(() => auth.hideShell, (hidden) => hidden && reset())

  return {
    section, cleanup, presetService, folder, overview, duplicates, trash, operations, rev, data, needsUpdate, notConnected, forbidden, services, live, lost,
    loadOverview, loadDuplicates, loadTrash, loadOperations, saveConfig, refresh, track, stopTracking, request, openLibrary, openHistory, reset,
  }
})
