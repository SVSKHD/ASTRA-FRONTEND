import { defineStore } from 'pinia'
import { computed, ref, watch, type WatchStopHandle } from 'vue'
import { useMockAdapters } from '@/api/client'
import { documents, tombstoneTarget, type ChangesOut } from '@/services/documents'
import { useAuth } from './auth'
import { useSettings, type WorkspaceSettings } from './settings'
import { useWorkspace } from './workspace'
import { useTheme } from './theme'
import type { ThemeSettings } from '@/theme/themes'
import { deviceLabel, useSyncLog } from './syncLog'

/**
 * Keeps the workspace (tasks, notes, reminders, events, tags, timeline, workspace
 * settings) in Aureon's document store, one document per item, so it survives
 * reloads and follows you across devices.
 *
 * - Namespaces are `astra-ws4.*`, separate from dev01's `aureon-notes`, so the
 *   two apps never overwrite each other.
 * - After sign-in every namespace is read; afterwards only changed or deleted
 *   items are written (debounced). A failed write stays pending and is retried.
 * - Other devices' changes arrive through /api/finance/changes every few seconds
 *   while the tab is visible. An item with unsaved local edits is not overwritten.
 * - Last write wins per item.
 */

type Item = { id: string } & Record<string, unknown>
type CollKey = 'tasks' | 'notes' | 'reminders' | 'events' | 'tags' | 'log' | 'projects' | 'fitness'

export const NS: Record<CollKey | 'prefs', string> = {
  tasks: 'astra-ws4.tasks',
  notes: 'astra-ws4.notes',
  reminders: 'astra-ws4.reminders',
  events: 'astra-ws4.events',
  tags: 'astra-ws4.tags',
  log: 'astra-ws4.log',
  projects: 'astra-ws4.projects',
  fitness: 'astra-ws4.fitness',
  prefs: 'astra-ws4.prefs',
}
const COLLS = Object.keys(NS).filter((k) => k !== 'prefs') as CollKey[]
const PREFS_ID = 'settings'
/** concurrent document writes per flush */
const FLUSH_PARALLEL = 6
/** theme choices follow you too (separate document so a theme tweak doesn't rewrite settings) */
const THEME_ID = 'theme'
/** adaptive: 5 s while things change, backing off to 30 s when quiet; 60 s max after errors */
const POLL_MS = 5_000
const POLL_IDLE_MS = 15_000
const POLL_QUIET_MS = 30_000
const POLL_MAX_MS = 60_000
const FLUSH_MS = 600
/** first cursor reaches back this far to cover clock skew */
const SKEW_MS = 5 * 60_000
/** writes at most this big go out with keepalive (they survive a reload / closing the app) */
const KEEPALIVE_MAX = 12_000
/** item collections whose activity is worth logging one by one */
const LOGGED = new Set(['tasks', 'notes', 'reminders'])

/** Who wrote a document: device + build. Stored with the item as `_w`, ignored when comparing. */
export interface Writer {
  d: string
  b: string
  at: string
}
const BUILD_ID = typeof __BUILD__ !== 'undefined' ? __BUILD__.id : 'dev'
/** A document's item without the writer stamp. */
export function stripWriter(data: unknown): { item: Record<string, unknown>; w: Writer | null } {
  const { _w, ...item } = (data ?? {}) as Record<string, unknown> & { _w?: Writer }
  return { item, w: _w ?? null }
}

/** JSON with sorted keys, so two equal objects always compare equal. */
export function stableJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x,
  )
}

export const useWorkspaceSync = defineStore('workspaceSync', () => {
  const live = !useMockAdapters()
  const ws = useWorkspace()
  const settings = useSettings()
  const theme = useTheme()
  const auth = useAuth()

  /** 'unsupported': this Aureon has no /api/finance/documents (the workspace stays in this tab only) */
  const state = ref<'idle' | 'loading' | 'ready' | 'error' | 'unsupported'>('idle')
  const error = ref('')
  const pending = ref(0)
  const lastSyncAt = ref<number | null>(null)

  /** What Aureon holds, per namespace: id → stable JSON. */
  const synced: Record<string, Map<string, string>> = Object.fromEntries(Object.values(NS).map((n) => [n, new Map()]))
  let cursor = ''
  /** server updated_at of the version we hold, per 'ns/id' */
  const ver = new Map<string, string>()
  /**
   * Items deleted here: 'ns/id' → the last server version we knew. A copy from the change
   * feed that is not newer than that is stale and must not bring the item back.
   */
  const gone = new Map<string, string>()
  const key = (ns: string, id: string) => ns + '/' + id
  const log = useSyncLog()
  const short = (ns: string) => ns.replace(/^astra-ws4\./, '')
  const titleOf = (k: string, id: string) => {
    const it = (ws as unknown as Record<string, Item[]>)[k]?.find?.((x) => String(x.id) === id)
    return typeof it?.title === 'string' ? (it.title as string).slice(0, 80) : undefined
  }
  const writerText = (w: Writer | null) => (w ? `written by ${w.d} · build ${w.b} · ${w.at.slice(11, 19)}` : 'no writer stamp (an older build, or another app)')

  /**
   * Deletes not yet confirmed by Aureon, kept on this device: if the page closes before the
   * request lands, the next load finishes the delete instead of showing the item again.
   */
  const outboxKey = () => 'astra-sync-outbox:' + (auth.user.email || '?')
  /** 'ns/id' → when it was deleted here (and its title, for the activity log) */
  type Pend = { t: number; title?: string }
  const readOutbox = (): Record<string, Pend> => {
    try {
      const raw = JSON.parse(localStorage.getItem(outboxKey()) || '{}') as Record<string, Pend | number>
      return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'number' ? { t: v } : v]))
    } catch {
      return {}
    }
  }
  const writeOutbox = (o: Record<string, Pend>) => {
    try {
      if (Object.keys(o).length) localStorage.setItem(outboxKey(), JSON.stringify(o))
      else localStorage.removeItem(outboxKey())
    } catch {
      /* storage blocked */
    }
  }
  let stops: WatchStopHandle[] = []
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let flushTimer: ReturnType<typeof setTimeout> | undefined
  let delay = POLL_MS
  /** consecutive polls that brought nothing new */
  let quiet = 0
  let running = false
  let flushing = false
  /** loaded once in this tab: a re-sign-in after expiry resumes instead of reloading */
  let loadedFor: string | null = null

  const arr = (k: CollKey) => ws[k] as unknown as Item[]
  const setArr = (k: CollKey, v: Item[]) => ((ws[k] as unknown as Item[]) = v)
  const sortLog = (l: Item[]) => l.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)))

  async function loadAll() {
    state.value = 'loading'
    error.value = ''
    // take the cursor before reading so nothing written meanwhile is missed
    cursor = new Date(Date.now() - SKEW_MS).toISOString()
    try {
      const [colls, prefs] = await Promise.all([Promise.all(COLLS.map((k) => documents.list(NS[k]))), documents.list(NS.prefs)])
      const outbox = readOutbox()
      const deletedBefore = log.confirmedDeletes()
      let resumed = 0
      COLLS.forEach((k, i) => {
        const docs = colls[i]
        const m = synced[NS[k]]
        m.clear()
        const items: Item[] = []
        docs.forEach((d) => {
          const { item, w } = stripWriter(d.data)
          const it = { ...item, id: d.doc_id } as Item
          m.set(d.doc_id, stableJson(it))
          ver.set(key(NS[k], d.doc_id), d.updated_at)
          const kk = key(NS[k], d.doc_id)
          // deleted here but the delete never landed: finish it (unless re-created after the delete)
          const pend = outbox[kk]
          if (pend && !(w && Date.parse(w.at) > pend.t)) {
            resumed++
            log.add({ kind: 'resume', ns: NS[k], id: d.doc_id, title: typeof it.title === 'string' ? it.title : undefined, note: 'deleted on this device before the last reload; finishing the delete' })
            return
          }
          // a delete Aureon confirmed earlier, yet the item is back: say who wrote it
          const gone = LOGGED.has(k) ? deletedBefore.get(short(NS[k]) + '/' + d.doc_id) : undefined
          if (gone && !pend && !log.entries.some((e) => e.kind === 'back' && e.at > gone && e.ns === short(NS[k]) && e.id === d.doc_id))
            log.add({ kind: 'back', ns: NS[k], id: d.doc_id, title: typeof it.title === 'string' ? it.title : undefined, note: `deleted ${new Date(gone).toISOString().slice(11, 19)} (confirmed), server copy updated ${d.updated_at.slice(11, 19)} · ${writerText(w)}` })
          items.push(it)
        })
        // keep the default tag palette until the user has tags of their own
        if (k === 'tags' && !docs.length) return
        setArr(k, k === 'log' ? sortLog(items) : items)
      })
      // deletes sent as the page closed: if the item is gone, Aureon got them
      const present = new Set(COLLS.flatMap((k, i) => colls[i].map((d) => key(NS[k], d.doc_id))))
      let landed = 0
      for (const kk of Object.keys(outbox)) {
        if (present.has(kk)) continue
        landed++
        const i = kk.indexOf('/')
        const ns = kk.slice(0, i)
        if (LOGGED.has(short(ns))) log.add({ kind: 'delete', ns, id: kk.slice(i + 1), title: outbox[kk].title, status: 204, note: 'sent as the page closed; confirmed gone after the reload' })
        delete outbox[kk]
      }
      if (landed) writeOutbox(outbox)
      log.add({ kind: 'load', note: `${colls[0].length} tasks · ${colls[1].length} notes · ${colls[2].length} reminders on Aureon${resumed ? ` · finishing ${resumed} delete${resumed > 1 ? 's' : ''}` : ''} · ${deviceLabel()} · build ${BUILD_ID}` })
      const p = prefs.find((d) => d.doc_id === PREFS_ID)
      synced[NS.prefs].clear()
      if (p) {
        Object.assign(settings.s, p.data as Partial<WorkspaceSettings>)
        synced[NS.prefs].set(PREFS_ID, stableJson(settings.s))
      }
      const th = prefs.find((d) => d.doc_id === THEME_ID)
      if (th) {
        theme.theme = { ...theme.theme, ...(th.data as Partial<ThemeSettings>) }
        synced[NS.prefs].set(THEME_ID, stableJson(theme.theme))
      }
      state.value = 'ready'
      lastSyncAt.value = Date.now()
      return true
    } catch (e) {
      if ((e as { status?: number }).status === 404) {
        // The Agents Assembler build may not include the document store dev01 used.
        state.value = 'unsupported'
        error.value = 'This Aureon has no workspace storage (/api/finance/documents) · changes stay in this tab'
      } else {
        state.value = 'error'
        error.value = (e as Error).message || 'Couldn’t load your workspace from Aureon'
      }
      return false
    }
  }

  const titleFromSynced = (json: string | undefined) => {
    try {
      const t = json ? (JSON.parse(json) as { title?: unknown }).title : undefined
      return typeof t === 'string' ? t.slice(0, 80) : undefined
    } catch {
      return undefined
    }
  }
  /** Local items that differ from what Aureon holds (to write) and ids Aureon holds that are gone locally (to delete). */
  function diff() {
    const puts: { ns: string; id: string; json: string; data: Record<string, unknown> }[] = []
    const dels: { ns: string; id: string; title?: string }[] = []
    for (const k of COLLS) {
      const m = synced[NS[k]]
      const seen = new Set<string>()
      for (const it of arr(k)) {
        const id = String(it.id)
        seen.add(id)
        const json = stableJson(it)
        if (m.get(id) !== json) puts.push({ ns: NS[k], id, json, data: JSON.parse(json) })
      }
      for (const id of m.keys()) if (!seen.has(id)) dels.push({ ns: NS[k], id, title: titleFromSynced(m.get(id)) })
    }
    const pj = stableJson(settings.s)
    if (synced[NS.prefs].get(PREFS_ID) !== pj) puts.push({ ns: NS.prefs, id: PREFS_ID, json: pj, data: JSON.parse(pj) })
    const tj = stableJson(theme.theme)
    if (synced[NS.prefs].get(THEME_ID) !== tj) puts.push({ ns: NS.prefs, id: THEME_ID, json: tj, data: JSON.parse(tj) })
    return { puts, dels }
  }

  async function flush() {
    if (state.value !== 'ready') return
    if (flushing) return scheduleFlush()
    flushing = true
    const { puts, dels } = diff()
    pending.value = puts.length + dels.length
    let failed = 0
    let waitMs = 5_000
    const fail = (e: unknown) => {
      failed++
      const ra = (e as { status?: number; retryAfter?: number }).status === 429 ? (e as { retryAfter?: number }).retryAfter : undefined
      if (ra) waitMs = Math.max(waitMs, ra * 1000)
    }
    // remember deletes on this device until Aureon confirms them
    if (dels.length) {
      const ob = readOutbox()
      dels.forEach((d) => (ob[key(d.ns, d.id)] ??= { t: Date.now(), title: d.title }))
      writeOutbox(ob)
    }
    const status = (e: unknown) => (e as { status?: number }).status ?? 0
    const many = puts.length > 20
    let savedCount = 0
    const stamp: Writer = { d: deviceLabel(), b: BUILD_ID, at: new Date().toISOString() }
    // a few requests at a time: a large change (an import) must not flood Aureon
    const jobs: (() => Promise<void>)[] = [
      // deletes first: they are small and must land before the page can go away
      ...dels.map((d) => async () => {
        const k = short(d.ns)
        try {
          gone.set(key(d.ns, d.id), ver.get(key(d.ns, d.id)) ?? '')
          await documents.remove(d.ns, d.id, { keepalive: true })
          synced[d.ns].delete(d.id)
          const ob = readOutbox()
          delete ob[key(d.ns, d.id)]
          writeOutbox(ob)
          if (LOGGED.has(k)) log.add({ kind: 'delete', ns: d.ns, id: d.id, title: d.title, status: 204 })
        } catch (e) {
          fail(e)
          if (LOGGED.has(k)) log.add({ kind: 'delete', ns: d.ns, id: d.id, title: d.title, status: status(e), note: (e as Error).message })
        }
      }),
      ...puts.map((p) => async () => {
        const k = short(p.ns)
        try {
          const data = p.ns === NS.prefs ? p.data : { ...p.data, _w: stamp }
          const out = await documents.put(p.ns, p.id, data, { keepalive: p.json.length < KEEPALIVE_MAX && !many })
          synced[p.ns].set(p.id, p.json)
          if (out?.updated_at) ver.set(key(p.ns, p.id), out.updated_at)
          gone.delete(key(p.ns, p.id))
          savedCount++
          if (LOGGED.has(k) && !many) log.add({ kind: 'put', ns: p.ns, id: p.id, title: typeof p.data.title === 'string' ? p.data.title.slice(0, 80) : undefined, status: 200 })
        } catch (e) {
          fail(e)
          if (LOGGED.has(k)) log.add({ kind: 'put', ns: p.ns, id: p.id, title: typeof p.data.title === 'string' ? p.data.title.slice(0, 80) : undefined, status: status(e), note: (e as Error).message })
        }
      }),
    ]
    let next = 0
    const worker = async () => {
      while (next < jobs.length) {
        await jobs[next++]()
        pending.value = Math.max(0, jobs.length - next) + failed
      }
    }
    await Promise.all(Array.from({ length: Math.min(FLUSH_PARALLEL, jobs.length) }, worker))
    if (many) log.add({ kind: 'put', status: 200, note: `saved ${savedCount} of ${puts.length} items in one go` })
    flushing = false
    pending.value = failed
    if (failed) {
      error.value = `${failed} change${failed > 1 ? 's' : ''} not saved yet · retrying`
      scheduleFlush(waitMs)
    } else {
      if (puts.length || dels.length) lastSyncAt.value = Date.now()
      error.value = ''
    }
  }
  function scheduleFlush(ms = FLUSH_MS) {
    clearTimeout(flushTimer)
    flushTimer = setTimeout(() => void flush(), ms)
  }

  /** Apply another device's changes; items with unsaved local edits keep the local version. */
  function apply(batch: ChangesOut) {
    const byNs = new Map<string, CollKey>(COLLS.map((k) => [NS[k], k]))
    const touched = new Set<CollKey>()
    const isDirty = (k: CollKey, id: string) => {
      const local = arr(k).find((x) => String(x.id) === id)
      const s = synced[NS[k]].get(id)
      // dirty = there is a local version Aureon doesn't have yet,
      // or it was deleted here and the delete hasn't reached Aureon yet
      return local ? stableJson(local) !== s : s !== undefined
    }
    for (const d of batch.documents) {
      if (d.namespace === NS.prefs && d.doc_id === THEME_ID) {
        const json = stableJson({ ...theme.theme, ...(d.data as object) })
        if (synced[NS.prefs].get(THEME_ID) === stableJson(theme.theme) && json !== stableJson(theme.theme)) {
          theme.theme = { ...theme.theme, ...(d.data as Partial<ThemeSettings>) }
          synced[NS.prefs].set(THEME_ID, stableJson(theme.theme))
        }
        continue
      }
      if (d.namespace === NS.prefs && d.doc_id === PREFS_ID) {
        const json = stableJson(d.data)
        if (synced[NS.prefs].get(PREFS_ID) === stableJson(settings.s) && json !== stableJson(settings.s)) {
          Object.assign(settings.s, d.data as Partial<WorkspaceSettings>)
          synced[NS.prefs].set(PREFS_ID, stableJson(settings.s))
        }
        continue
      }
      const k = byNs.get(d.namespace)
      if (!k) continue
      const { item: data, w } = stripWriter(d.data)
      const item = { ...data, id: d.doc_id } as Item
      const json = stableJson(item)
      // deleted here: only a genuinely newer version (re-created elsewhere) comes back
      const g = gone.get(key(d.namespace, d.doc_id))
      if (g !== undefined && (!g || !d.updated_at || d.updated_at <= g)) {
        if (LOGGED.has(k)) log.add({ kind: 'stale', ns: d.namespace, id: d.doc_id, title: typeof item.title === 'string' ? item.title : undefined, note: 'old copy of an item deleted here: ignored' })
        continue
      }
      if (synced[d.namespace].get(d.doc_id) === json || isDirty(k, d.doc_id)) continue
      if (g !== undefined && LOGGED.has(k)) log.add({ kind: 'back', ns: d.namespace, id: d.doc_id, title: typeof item.title === 'string' ? item.title : undefined, note: `re-created after the delete · ${writerText(w)}` })
      else if (LOGGED.has(k) && !arr(k).some((x) => String(x.id) === d.doc_id)) log.add({ kind: 'in', ns: d.namespace, id: d.doc_id, title: typeof item.title === 'string' ? item.title : undefined, note: writerText(w) })
      gone.delete(key(d.namespace, d.doc_id))
      synced[d.namespace].set(d.doc_id, json)
      if (d.updated_at) ver.set(key(d.namespace, d.doc_id), d.updated_at)
      const list = arr(k)
      const i = list.findIndex((x) => String(x.id) === d.doc_id)
      setArr(k, i >= 0 ? list.map((x, j) => (j === i ? item : x)) : [...list, item])
      touched.add(k)
    }
    for (const t of batch.deleted) {
      const tg = tombstoneTarget(t)
      const k = tg && byNs.get(tg.namespace)
      if (!tg || !k || isDirty(k, tg.docId)) continue
      synced[tg.namespace].delete(tg.docId)
      if (LOGGED.has(k) && arr(k).some((x) => String(x.id) === tg.docId)) log.add({ kind: 'gone-in', ns: tg.namespace, id: tg.docId, title: titleOf(k, tg.docId), note: 'deleted on another device' })
      if (arr(k).some((x) => String(x.id) === tg.docId)) {
        setArr(k, arr(k).filter((x) => String(x.id) !== tg.docId))
        touched.add(k)
      }
    }
    if (touched.has('log')) setArr('log', sortLog(arr('log')))
    if (touched.size) lastSyncAt.value = Date.now()
    return touched.size > 0
  }

  async function poll() {
    if (running || state.value !== 'ready') return
    if (globalThis.document?.visibilityState === 'hidden') return schedulePoll()
    running = true
    try {
      let truncated = true
      while (truncated) {
        const batch = await documents.changes(cursor)
        cursor = batch.cursor
        truncated = batch.truncated === true
        if (apply(batch)) quiet = 0
        else quiet++
      }
      delay = quiet > 20 ? POLL_QUIET_MS : quiet > 6 ? POLL_IDLE_MS : POLL_MS
    } catch {
      delay = Math.min(delay * 2, POLL_MAX_MS)
    } finally {
      running = false
    }
    schedulePoll()
  }
  function schedulePoll() {
    clearTimeout(pollTimer)
    if (state.value !== 'ready') return
    pollTimer = setTimeout(() => void poll(), delay)
  }
  /** Something happened here or the user came back: sync at full speed again. */
  function wake() {
    quiet = 0
    delay = POLL_MS
    if (state.value === 'error' && auth.signedIn) return void start()
    if (state.value !== 'ready') return
    void flush()
    clearTimeout(pollTimer)
    void poll()
  }

  function watchLocal() {
    stops.forEach((x) => x())
    const onLocal = () => {
      quiet = 0
      delay = POLL_MS
      scheduleFlush()
    }
    stops = [
      ...COLLS.map((k) => watch(() => ws[k], onLocal, { deep: true })),
      watch(() => settings.s, onLocal, { deep: true }),
      watch(() => theme.theme, onLocal, { deep: true }),
    ]
  }

  async function start() {
    if (!live) return
    stop()
    const who = auth.user.email || '?'
    if (loadedFor && loadedFor === who) {
      // Re-sign-in after the session expired: keep what is on screen (including edits made
      // while signed out), push it, and catch up from the last cursor.
      state.value = 'ready'
      watchLocal()
      wake()
      return
    }
    if (loadedFor && loadedFor !== who) reset()
    if (!(await loadAll())) return
    loadedFor = who
    watchLocal()
    // upload anything created locally before the load finished (e.g. default tags)
    scheduleFlush(50)
    schedulePoll()
  }
  function stop() {
    stops.forEach((x) => x())
    stops = []
    clearTimeout(pollTimer)
    clearTimeout(flushTimer)
    if (state.value === 'ready') state.value = 'idle'
  }
  /** Signed out: this device no longer holds the workspace. */
  function reset() {
    stop()
    Object.values(synced).forEach((m) => m.clear())
    cursor = ''
    loadedFor = null
    pending.value = 0
    error.value = ''
    state.value = 'idle'
    ws.tasks = []
    ws.notes = []
    ws.reminders = []
    ws.events = []
    ws.log = []
    ws.fitness = []
  }
  /** Retry after an error (Connections → Retry). */
  const retry = () => (state.value === 'ready' ? flush() : start())

  const status = computed(() =>
    state.value === 'loading'
      ? { st: 'syncing' as const, sub: 'Loading your workspace…' }
      : state.value === 'error'
        ? { st: 'failed' as const, sub: error.value }
        : state.value === 'unsupported'
          ? { st: 'disconnected' as const, sub: error.value }
        : pending.value
          ? { st: 'degraded' as const, sub: error.value || `${pending.value} changes waiting` }
          : state.value === 'ready'
            ? { st: 'connected' as const, sub: `${ws.tasks.length} tasks · ${ws.notes.length} notes · ${ws.reminders.length} reminders` }
            : { st: 'disconnected' as const, sub: 'Not loaded' },
  )

  if (live) {
    // Real data only: start empty until Aureon answers (tags keep the default palette).
    ws.tasks = []
    ws.notes = []
    ws.reminders = []
    ws.events = []
    ws.log = []
    ws.fitness = []
    watch(
      () => auth.signedIn,
      (on) => (on ? void start() : stop()),
      { immediate: true },
    )
    // explicit sign-out (not session expiry) clears this device's copy
    watch(
      () => auth.ph,
      (ph) => ph === 'out' && reset(),
    )
    const doc = globalThis.document
    doc?.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') void flush() // don't leave edits behind
      else wake()
    })
    globalThis.addEventListener?.('focus', wake)
    globalThis.addEventListener?.('online', wake)
    globalThis.addEventListener?.('pagehide', () => void flush())
  }

  /** ids Aureon has confirmed holding, across the task, note and reminder collections */
  const savedIds = () => new Set<string>((['tasks', 'notes', 'reminders'] as CollKey[]).flatMap((k) => [...synced[NS[k]].keys()]))

  return { live, state, error, pending, lastSyncAt, status, start, stop, reset, flush, retry, apply, loadAll, savedIds }
})
