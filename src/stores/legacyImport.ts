import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { aureon, useMockAdapters } from '@/api/client'
import { nowStamp, TODAY } from '@/lib/date'
import { documents } from '@/services/documents'
import { convertLegacy, legacyCounts, readLegacyWorkspace, type Converted, type LegacyWorkspace } from '@/services/legacyImport'
import { useAuth } from './auth'
import { useUi } from './ui'
import { useWorkspace } from './workspace'
import { NS, useWorkspaceSync } from './workspaceSync'
import { useSyncLog } from './syncLog'

/** Saved in astra-ws4.prefs: what has been brought over, so it never comes over twice. */
const MARKER_ID = 'legacy-import'
export interface Marker {
  version?: number
  at: string
  docId: string
  sourceUpdatedAt: string
  /** every id ever imported (deleted ones included, so a delete is final) */
  ids?: string[]
  imported: { tasks: number; notes: number; reminders: number }
  /** goal items an earlier version imported have been removed */
  goalsCleaned?: boolean
}

/**
 * Brings the dev01 workspace into this app: todos and tasks (not goals, nor anything filed
 * under a goal), notes and reminders.
 *
 * - Runs once per account, automatically, after the workspace has loaded from Aureon.
 * - The record of imported ids is saved BEFORE anything is added. If saving it fails, nothing
 *   is imported. So an item deleted here is never imported again, even if the import itself
 *   was interrupted.
 * - An account that already has imported items but no record (an earlier, interrupted import)
 *   is treated as imported: the record is written and nothing is re-added.
 * - Goal items an earlier version brought over are removed once (with Undo).
 * - Settings → "Previous Astra workspace" imports only items added in dev01 since.
 */
export const useLegacyImport = defineStore('legacyImport', () => {
  const live = !useMockAdapters()
  const auth = useAuth()
  const ws = useWorkspace()
  const sync = useWorkspaceSync()
  const ui = useUi()
  const slog = useSyncLog()

  const state = ref<'idle' | 'checking' | 'none' | 'available' | 'importing' | 'done' | 'error'>('idle')
  const error = ref('')
  const marker = ref<Marker | null>(null)
  const source = ref<{ docId: string; updatedAt: string; counts: ReturnType<typeof legacyCounts>; data: LegacyWorkspace } | null>(null)
  const preview = ref<Converted | null>(null)
  /** goal items present here that should not be */
  const goalLeftovers = ref<string[]>([])
  const last = ref<{ tasks: number; notes: number; reminders: number } | null>(null)

  const localIds = () => new Set<string>([...ws.tasks, ...ws.notes, ...ws.reminders].map((x) => String(x.id)))
  const isLegacyId = (id: string) => id.startsWith('l1-')
  /** every non-goal item the dev01 document has, as our ids */
  const allSourceIds = (data: LegacyWorkspace) => {
    const c = convertLegacy(data, { today: TODAY, now: nowStamp(), have: new Set() })
    return [...c.tasks, ...c.notes, ...c.reminders].map((x) => x.id)
  }

  async function readMarker(): Promise<Marker | null> {
    const r = await aureon.GET('/api/finance/documents/{namespace}/{doc_id}', { params: { path: { namespace: NS.prefs, doc_id: MARKER_ID } } })
    return r.response.ok && r.data ? (r.data.data as unknown as Marker) : null
  }
  async function writeMarker(m: Marker) {
    await documents.put(NS.prefs, MARKER_ID, m as unknown as Record<string, unknown>)
    if (marker.value?.ids?.length !== m.ids?.length) slog.add({ kind: 'import', note: `import record saved: ${m.ids?.length ?? 0} dev01 items handled (deleted ones never come back)` })
    marker.value = m
  }

  /** Look for a dev01 workspace and work out what would be added (and what must not be here). */
  async function check() {
    if (!live || !auth.signedIn) return
    state.value = 'checking'
    error.value = ''
    try {
      const [m, src] = await Promise.all([readMarker(), readLegacyWorkspace(auth.user.id)])
      marker.value = m
      if (!src) {
        source.value = null
        preview.value = null
        goalLeftovers.value = []
        state.value = 'none'
        return
      }
      source.value = { docId: src.docId, updatedAt: src.updatedAt, counts: legacyCounts(src.data), data: src.data }
      const here = localIds()
      const have = new Set<string>([...here, ...(m?.ids ?? [])])
      // imported before without a full record: everything in dev01 counts as handled
      if (!m?.ids && [...here].some(isLegacyId)) allSourceIds(src.data).forEach((id) => have.add(id))
      preview.value = convertLegacy(src.data, { today: TODAY, now: nowStamp(), have })
      goalLeftovers.value = preview.value.goalItemIds.filter((id) => here.has(id))
      const n = preview.value.tasks.length + preview.value.notes.length + preview.value.reminders.length
      state.value = n ? 'available' : 'done'
    } catch (e) {
      state.value = 'error'
      error.value = (e as Error).message || 'Couldn’t read your previous workspace'
    }
  }

  /** Remove goal items an earlier import brought over (one Undo restores them). */
  function removeGoalLeftovers(): number {
    const drop = new Set(goalLeftovers.value)
    if (!drop.size) return 0
    const before = { tasks: ws.tasks, reminders: ws.reminders }
    const n = ws.tasks.filter((t) => drop.has(t.id)).length + ws.reminders.filter((r) => drop.has(r.id)).length
    ws.tasks = ws.tasks.filter((t) => !drop.has(t.id))
    ws.reminders = ws.reminders.filter((r) => !drop.has(r.id))
    goalLeftovers.value = []
    if (n) slog.add({ kind: 'import', note: `removed ${n} goal item${n > 1 ? 's' : ''} an earlier import brought over` })
    if (n)
      ui.toast(`Removed ${n} goal item${n > 1 ? 's' : ''} brought over from dev01`, 'flag', () => {
        ws.tasks = [...before.tasks]
        ws.reminders = [...before.reminders]
        ui.toast('Restored', 'undo')
      })
    return n
  }

  /** Make sure the record exists and lists everything already handled (no import). */
  async function recordHandled() {
    const src = source.value
    if (!src) return
    const saved = sync.savedIds()
    const ids = new Set<string>([...(marker.value?.ids ?? []), ...[...localIds()].filter((id) => isLegacyId(id) && saved.has(id))])
    if (!marker.value?.ids) allSourceIds(src.data).forEach((id) => ids.add(id))
    await writeMarker({
      version: 2,
      at: marker.value?.at ?? new Date().toISOString(),
      docId: src.docId,
      sourceUpdatedAt: src.updatedAt,
      ids: [...ids],
      imported: marker.value?.imported ?? { tasks: 0, notes: 0, reminders: 0 },
      goalsCleaned: true,
    })
  }

  /** Add the previewed items. The record is saved first; without it nothing is added. */
  async function run(): Promise<boolean> {
    if (state.value === 'importing') return false
    if (sync.state !== 'ready') {
      error.value = 'Your workspace hasn’t finished loading from Aureon yet. Try again in a moment.'
      return false
    }
    if (!preview.value || !source.value) await check()
    const p = preview.value
    const src = source.value
    if (!p || !src) return false
    state.value = 'importing'
    error.value = ''
    const here = localIds()
    const tasks = p.tasks.filter((t) => !here.has(t.id))
    const notes = p.notes.filter((n) => !here.has(n.id))
    const reminders = p.reminders.filter((r) => !here.has(r.id))
    const newIds = [...tasks, ...notes, ...reminders].map((x) => x.id)
    const prev = marker.value
    const record = (ids: string[], counts = prev?.imported ?? { tasks: 0, notes: 0, reminders: 0 }) =>
      writeMarker({
        version: 2,
        at: new Date().toISOString(),
        docId: src.docId,
        sourceUpdatedAt: src.updatedAt,
        ids: [...new Set([...(marker.value?.ids ?? prev?.ids ?? []), ...[...here].filter(isLegacyId), ...ids])],
        imported: counts,
        goalsCleaned: true,
      })
    try {
      // 1. the record exists before anything is added (what is already here counts as handled)
      await record([])
    } catch (e) {
      state.value = 'error'
      error.value = 'Couldn’t save the import record, so nothing was imported: ' + ((e as Error).message || 'request failed')
      return false
    }
    p.tags.forEach((g) => ws.ensureTag(g))
    if (tasks.length) ws.tasks = [...ws.tasks, ...tasks]
    if (notes.length) ws.notes = [...ws.notes, ...notes]
    if (reminders.length) ws.reminders = [...ws.reminders, ...reminders]
    // 2. saved by the normal workspace sync (which keeps retrying anything Aureon refuses for now)
    for (let i = 0; i < 8; i++) {
      await sync.flush()
      if (sync.pending === 0) break
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
    }
    // 3. only items Aureon confirmed join the record: anything not saved yet is imported again
    //    next time, while anything saved and later deleted here is never brought back
    const saved = sync.savedIds()
    const done = newIds.filter((id) => saved.has(id))
    try {
      await record(done, {
        tasks: tasks.filter((t) => saved.has(t.id)).length + (prev?.imported.tasks ?? 0),
        notes: notes.filter((n) => saved.has(n.id)).length + (prev?.imported.notes ?? 0),
        reminders: reminders.filter((r) => saved.has(r.id)).length + (prev?.imported.reminders ?? 0),
      })
    } catch {
      /* recorded on the next visit (auto adds everything imported that is here) */
    }
    last.value = { tasks: tasks.length, notes: notes.length, reminders: reminders.length }
    preview.value = { ...p, tasks: [], notes: [], reminders: [] }
    state.value = 'done'
    slog.add({ kind: 'import', note: `added ${newIds.length} from dev01 (${tasks.length} tasks, ${notes.length} notes, ${reminders.length} reminders); ${done.length} confirmed saved` })
    if (newIds.length) {
      const parts = [tasks.length && `${tasks.length} task${tasks.length > 1 ? 's' : ''}`, notes.length && `${notes.length} note${notes.length > 1 ? 's' : ''}`, reminders.length && `${reminders.length} reminder${reminders.length > 1 ? 's' : ''}`].filter(Boolean)
      ui.toast(`Brought over ${parts.join(', ')} from your previous Astra`, 'move_to_inbox')
    }
    return true
  }

  /** Once per account and session, after the workspace has loaded. */
  async function auto() {
    await check()
    if (state.value === 'error' || state.value === 'none' || !source.value) return
    const cleaned = removeGoalLeftovers()
    const importedBefore = !!marker.value || [...localIds()].some(isLegacyId)
    try {
      // first import, or finishing one that was interrupted (recorded and deleted items never return)
      if (state.value === 'available' && (!importedBefore || marker.value?.version === 2)) await run()
      else {
        const saved = sync.savedIds()
        const unrecorded = [...localIds()].filter((id) => isLegacyId(id) && saved.has(id) && !marker.value?.ids?.includes(id))
        if (!marker.value?.ids || cleaned || !marker.value.goalsCleaned || unrecorded.length) await recordHandled()
      }
    } catch {
      /* the record is retried next time */
    }
    if (cleaned) await check()
  }

  let autoFor: string | null = null
  if (live) {
    watch(
      () => (auth.signedIn && sync.state === 'ready' ? auth.user.id || auth.user.email : null),
      (who) => {
        if (!who || autoFor === who) return
        autoFor = who
        void auto()
      },
      { immediate: true },
    )
    watch(
      () => auth.signedIn,
      (on) => {
        if (on) return
        autoFor = null
        state.value = 'idle'
        marker.value = null
        source.value = null
        preview.value = null
        goalLeftovers.value = []
      },
    )
  }

  return { live, state, error, marker, source, preview, last, goalLeftovers, check, run, removeGoalLeftovers }
})
