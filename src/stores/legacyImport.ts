import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { aureon, useMockAdapters } from '@/api/client'
import { nowStamp, TODAY } from '@/lib/date'
import { documents } from '@/services/documents'
import { convertLegacy, legacyCounts, readLegacyWorkspace, type Converted } from '@/services/legacyImport'
import { useAuth } from './auth'
import { useUi } from './ui'
import { useWorkspace } from './workspace'
import { NS, useWorkspaceSync } from './workspaceSync'

/** Written to astra-ws4.prefs after an import, so other devices don't import again. */
const MARKER_ID = 'legacy-import'
interface Marker {
  at: string
  docId: string
  sourceUpdatedAt: string
  imported: { tasks: number; notes: number; reminders: number }
}

/**
 * Brings the dev01 workspace (todos, tasks, notes, reminders, tags) into this app.
 *
 * - Runs once per account, automatically, after the workspace has loaded from Aureon.
 *   The marker document makes it once per account, not once per device.
 * - Settings → "Import from previous Astra" runs it again on demand: only items not
 *   already here are added (stable ids), so nothing is duplicated and nothing you
 *   deleted here comes back unless you ask.
 * - Imported items are saved through the normal workspace sync (astra-ws4.*); the import
 *   counts as done only once Aureon has confirmed every write.
 */
export const useLegacyImport = defineStore('legacyImport', () => {
  const live = !useMockAdapters()
  const auth = useAuth()
  const ws = useWorkspace()
  const sync = useWorkspaceSync()
  const ui = useUi()

  const state = ref<'idle' | 'checking' | 'none' | 'available' | 'importing' | 'done' | 'error'>('idle')
  const error = ref('')
  const marker = ref<Marker | null>(null)
  const source = ref<{ docId: string; updatedAt: string; counts: ReturnType<typeof legacyCounts> } | null>(null)
  const preview = ref<Converted | null>(null)
  const last = ref<{ tasks: number; notes: number; reminders: number } | null>(null)

  const haveIds = () => new Set<string>([...ws.tasks, ...ws.notes, ...ws.reminders].map((x) => String(x.id)))

  async function readMarker(): Promise<Marker | null> {
    const r = await aureon.GET('/api/finance/documents/{namespace}/{doc_id}', { params: { path: { namespace: NS.prefs, doc_id: MARKER_ID } } })
    return r.response.ok && r.data ? (r.data.data as unknown as Marker) : null
  }

  /** Look for a dev01 workspace and work out what would be added. */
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
        state.value = 'none'
        return
      }
      source.value = { docId: src.docId, updatedAt: src.updatedAt, counts: legacyCounts(src.data) }
      preview.value = convertLegacy(src.data, { today: TODAY, now: nowStamp(), have: haveIds() })
      const n = preview.value.tasks.length + preview.value.notes.length + preview.value.reminders.length
      state.value = n ? 'available' : 'done'
    } catch (e) {
      state.value = 'error'
      error.value = (e as Error).message || 'Couldn’t read your previous workspace'
    }
  }

  /** Add the previewed items and wait until Aureon has saved them all. */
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
    // recompute against what is here right now (another device may have imported meanwhile)
    const have = haveIds()
    const tasks = p.tasks.filter((t) => !have.has(t.id))
    const notes = p.notes.filter((n) => !have.has(n.id))
    const reminders = p.reminders.filter((r) => !have.has(r.id))
    p.tags.forEach((g) => ws.ensureTag(g))
    if (tasks.length) ws.tasks = [...ws.tasks, ...tasks]
    if (notes.length) ws.notes = [...ws.notes, ...notes]
    if (reminders.length) ws.reminders = [...ws.reminders, ...reminders]
    try {
      // save now and keep going until every write is confirmed (429s back off inside flush)
      for (let i = 0; i < 8; i++) {
        await sync.flush()
        if (sync.pending === 0) break
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
      }
      if (sync.pending > 0) throw new Error(`${sync.pending} item${sync.pending > 1 ? 's' : ''} not saved yet · they’ll keep retrying`)
      const m: Marker = {
        at: new Date().toISOString(),
        docId: src.docId,
        sourceUpdatedAt: src.updatedAt,
        imported: { tasks: tasks.length + (marker.value?.imported.tasks ?? 0), notes: notes.length + (marker.value?.imported.notes ?? 0), reminders: reminders.length + (marker.value?.imported.reminders ?? 0) },
      }
      await documents.put(NS.prefs, MARKER_ID, m as unknown as Record<string, unknown>)
      marker.value = m
      last.value = { tasks: tasks.length, notes: notes.length, reminders: reminders.length }
      preview.value = { ...p, tasks: [], notes: [], reminders: [] }
      state.value = 'done'
      if (tasks.length || notes.length || reminders.length) {
        const parts = [tasks.length && `${tasks.length} task${tasks.length > 1 ? 's' : ''}`, notes.length && `${notes.length} note${notes.length > 1 ? 's' : ''}`, reminders.length && `${reminders.length} reminder${reminders.length > 1 ? 's' : ''}`].filter(Boolean)
        ui.toast(`Brought over ${parts.join(', ')} from your previous Astra`, 'move_to_inbox')
      }
      return true
    } catch (e) {
      state.value = 'error'
      error.value = (e as Error).message || 'Import failed'
      return false
    }
  }

  // once per account: after the workspace has loaded, import if it never happened
  let autoFor: string | null = null
  if (live) {
    watch(
      () => (auth.signedIn && sync.state === 'ready' ? auth.user.id || auth.user.email : null),
      async (who) => {
        if (!who || autoFor === who) return
        autoFor = who
        await check()
        if (state.value === 'available' && !marker.value) await run()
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
      },
    )
  }

  return { live, state, error, marker, source, preview, last, check, run }
})
