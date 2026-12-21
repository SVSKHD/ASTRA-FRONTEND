/**
 * Multi-select for the notes list (grid and list layouts).
 *
 * Enter: the Select tool, long-press a note (touch), or ⌘/Ctrl-click; Shift-click selects a range.
 * Bulk actions are one change with one Undo, saved through the normal workspace sync (deletes are
 * remembered on the device until Aureon confirms them, like a single delete).
 */
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { haptic } from '@/interaction/device'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { Note } from '@/types'

const plural = (n: number) => `${n} note${n === 1 ? '' : 's'}`

export const useNotesSelect = defineStore('notesSelect', () => {
  const ui = useUi()
  const ws = useWorkspace()

  const active = ref(false)
  const ids = ref<string[]>([])
  /** the notes on screen, in order (set by the view) */
  const visible = ref<string[]>([])
  let anchor: string | null = null

  const count = computed(() => ids.value.length)
  const has = (id: string) => ids.value.includes(id)
  const notes = computed(() => ids.value.map((id) => ws.notes.find((n) => n.id === id)).filter((n): n is Note => !!n))
  const allSelected = computed(() => visible.value.length > 0 && visible.value.every((id) => ids.value.includes(id)))
  const allPinned = computed(() => notes.value.length > 0 && notes.value.every((n) => n.pinned))

  function enter(first?: string) {
    if (!active.value) haptic(12)
    active.value = true
    if (first && !has(first)) ids.value = [...ids.value, first]
    if (first) anchor = first
  }
  function exit() {
    active.value = false
    ids.value = []
    anchor = null
  }
  function toggle(id: string) {
    ids.value = has(id) ? ids.value.filter((x) => x !== id) : [...ids.value, id]
    anchor = id
    haptic(6)
  }
  function range(to: string) {
    const v = visible.value
    const a = anchor ? v.indexOf(anchor) : -1
    const b = v.indexOf(to)
    if (a < 0 || b < 0) return toggle(to)
    ids.value = [...new Set([...ids.value, ...v.slice(Math.min(a, b), Math.max(a, b) + 1)])]
    anchor = to
  }
  function selectAll() {
    ids.value = allSelected.value ? [] : [...visible.value]
  }

  // leaving the tab ends selection; notes that left the view (search, filter) leave the selection
  watch(() => ui.tab, exit)
  watch(visible, (v) => {
    if (!active.value) return
    const keep = ids.value.filter((id) => v.includes(id))
    if (keep.length !== ids.value.length) ids.value = keep
  })

  function snapshot() {
    const notesBefore = ws.notes.slice()
    const tasksBefore = ws.tasks.slice()
    return () => {
      ws.notes = notesBefore
      ws.tasks = tasksBefore
      ui.toast('Undone', 'undo')
    }
  }

  /** Delete every selected note (tasks keep working; their links to these notes go). */
  function remove() {
    removeIds(ids.value)
    exit()
  }
  /** Delete these notes, one change with one Undo (the bar, or a swipe on one row). */
  function removeIds(which: string[]) {
    const list = which.map((id) => ws.notes.find((n) => n.id === id)).filter((n): n is Note => !!n)
    if (!list.length) return
    const undo = snapshot()
    const set = new Set(list.map((n) => n.id))
    const open = ui.props.note?.id
    if (typeof open === 'string' && set.has(open)) ui.close('note')
    ws.notes = ws.notes.filter((n) => !set.has(n.id))
    ws.tasks = ws.tasks.map((t) => (t.noteIds.some((x) => set.has(x)) ? { ...t, noteIds: t.noteIds.filter((x) => !set.has(x)) } : t))
    haptic(10)
    ui.toast(list.length === 1 ? `Deleted “${list[0].title || 'Untitled note'}”` : `Deleted ${plural(list.length)}`, 'delete', undo)
  }

  /** Archive (or bring back) the selection. */
  function archive(on: boolean) {
    archiveIds(ids.value, on)
    exit()
  }
  /** Archive or unarchive these notes, one change with one Undo. */
  function archiveIds(which: string[], on: boolean) {
    const set = new Set(which)
    const list = ws.notes.filter((n) => set.has(n.id) && !!n.archived !== on)
    if (!list.length) return
    const undo = snapshot()
    const open = ui.props.note?.id
    if (on && typeof open === 'string' && set.has(open)) ui.close('note')
    ws.notes = ws.notes.map((n) => (set.has(n.id) ? { ...n, archived: on || undefined } : n))
    haptic(10)
    const what = list.length === 1 ? `“${list[0].title || 'Untitled note'}”` : plural(list.length)
    ui.toast(on ? `Archived ${what}` : `${what} back in notes`, on ? 'archive' : 'unarchive', undo)
  }

  /** Pin all; if every selected note is pinned already, unpin them. */
  function pin() {
    const list = notes.value
    if (!list.length) return
    const undo = snapshot()
    const unpin = allPinned.value
    const set = new Set(list.map((n) => n.id))
    ws.notes = ws.notes.map((n) => (set.has(n.id) && n.pinned === unpin ? { ...n, pinned: !unpin } : n))
    haptic(10)
    ui.toast(unpin ? `Unpinned ${plural(list.length)}` : `Pinned ${plural(list.length)}`, 'push_pin', undo)
    exit()
  }

  return { active, ids, visible, count, notes, allSelected, allPinned, has, enter, exit, toggle, range, selectAll, remove, removeIds, archive, archiveIds, pin }
})
