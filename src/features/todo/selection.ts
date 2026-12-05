/**
 * Multi-select for the todo list.
 *
 * Enter: long-press a task (touch), the Select tool, or ⌘/Ctrl/Shift-click (desktop).
 * Every bulk action is one change with one Undo, logged per task like single actions,
 * and saved through the normal workspace sync.
 */
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { haptic } from '@/interaction/device'
import { TODAY, addDays, fmtDate, nowStamp, relDate } from '@/lib/date'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { ISODate, Task } from '@/types'

const plural = (n: number, w = 'task') => `${n} ${w}${n === 1 ? '' : 's'}`

export const useTodoSelect = defineStore('todoSelect', () => {
  const ui = useUi()
  const ws = useWorkspace()

  const active = ref(false)
  const ids = ref<string[]>([])
  /** the rows currently on screen, in order (set by the list) */
  const visible = ref<string[]>([])
  let anchor: string | null = null

  const count = computed(() => ids.value.length)
  const has = (id: string) => ids.value.includes(id)
  const tasks = computed(() => ids.value.map((id) => ws.task(id)).filter((t): t is Task => !!t))
  const allSelected = computed(() => visible.value.length > 0 && visible.value.every((id) => ids.value.includes(id)))
  const allDone = computed(() => tasks.value.length > 0 && tasks.value.every((t) => t.done))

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
  /** Shift-click: select the range from the last toggled row. */
  function range(to: string) {
    const v = visible.value
    const a = anchor ? v.indexOf(anchor) : -1
    const b = v.indexOf(to)
    if (a < 0 || b < 0) return toggle(to)
    const span = v.slice(Math.min(a, b), Math.max(a, b) + 1)
    ids.value = [...new Set([...ids.value, ...span])]
    anchor = to
  }
  function selectAll() {
    ids.value = allSelected.value ? [] : [...visible.value]
  }

  // leaving the list ends selection; rows that left the list leave the selection
  watch(() => [ui.selDate, ui.tab], exit)
  watch(visible, (v) => {
    if (!active.value) return
    const keep = ids.value.filter((id) => v.includes(id))
    if (keep.length !== ids.value.length) ids.value = keep
  })

  // ── bulk actions (one snapshot, one undo) ──
  function snapshot() {
    const before = ws.tasks.slice()
    const logLen = ws.log.length
    return () => {
      ws.tasks = before
      // drop the log lines this action added
      if (ws.log.length > logLen) ws.log = ws.log.slice(ws.log.length - logLen)
      ui.toast('Undone', 'undo')
    }
  }
  const ok = (msg: string, icon: string, undo: () => void) => {
    haptic(10)
    ui.toast(msg, icon, undo)
  }

  /** Complete all; if every selected task is already done, reopen them instead. */
  function complete() {
    const list = tasks.value
    if (!list.length) return
    const undo = snapshot()
    const now = nowStamp()
    const reopen = allDone.value
    const set = new Set(list.map((t) => t.id))
    ws.tasks = ws.tasks.map((t) => {
      if (!set.has(t.id)) return t
      if (reopen) return { ...t, done: false, end: null, history: [...t.history, { type: 'reopened', at: now }] }
      if (t.done) return t
      return { ...t, done: true, end: now, history: [...t.history, { type: 'done', at: now }] }
    })
    list.forEach((t) => (reopen || !t.done) && ws.addLog(reopen ? 'task_reopened' : 'task_done', t.title, { k: 'task', id: t.id }, 'Bulk action'))
    ok(reopen ? `Reopened ${plural(list.length)}` : `Completed ${plural(list.filter((t) => !t.done).length)}`, reopen ? 'replay' : 'check_circle', undo)
    exit()
  }

  function moveTo(date: ISODate) {
    const list = tasks.value.filter((t) => t.scheduled !== date)
    if (!list.length) return exit()
    const undo = snapshot()
    const set = new Set(list.map((t) => t.id))
    ws.tasks = ws.tasks.map((t) => (set.has(t.id) ? { ...t, scheduled: date } : t))
    list.forEach((t) => ws.addLog('task_moved', t.title, { k: 'task', id: t.id }, fmtDate(t.scheduled) + ' → ' + fmtDate(date)))
    ok(`Moved ${plural(list.length)} to ${relDate(date)}`, 'event_upcoming', undo)
    exit()
  }
  function pickDate() {
    ui.open('dp', { kind: 'todo', title: `Move ${plural(count.value)} to…`, onPick: (ds: string) => moveTo(ds) })
  }
  function moveMenu(e: MouseEvent) {
    const day = ui.selDate
    const mon = (() => {
      const d = new Date(TODAY + 'T12:00')
      const add = ((8 - d.getDay()) % 7) || 7
      return addDays(TODAY, add)
    })()
    ui.openMenu(e, [
      { icon: 'today', label: 'Today', hint: day === TODAY ? 'current' : '', disabled: day === TODAY, run: () => moveTo(TODAY) },
      { icon: 'event_upcoming', label: 'Tomorrow', run: () => moveTo(addDays(TODAY, 1)) },
      { icon: 'next_week', label: 'Next Monday', hint: fmtDate(mon), run: () => moveTo(mon) },
      { sep: true },
      { icon: 'calendar_month', label: 'Pick a date…', run: pickDate },
    ])
  }

  /** Tag menu: a tag every selected task has is removed from all; otherwise added to all. */
  function tagMenu(e: MouseEvent) {
    const list = tasks.value
    ui.openMenu(
      e,
      ws.tags.map((g) => {
        const n = list.filter((t) => t.tags.includes(g.id)).length
        const all = n === list.length && n > 0
        return {
          icon: all ? 'label_off' : 'sell',
          label: '#' + g.id,
          hint: n && !all ? `${n} of ${list.length}` : '',
          check: all,
          run: () => setTag(g.id, !all),
        }
      }),
    )
  }
  function setTag(tag: string, on: boolean) {
    const list = tasks.value
    if (!list.length) return
    const undo = snapshot()
    const set = new Set(list.map((t) => t.id))
    ws.tasks = ws.tasks.map((t) => {
      if (!set.has(t.id)) return t
      const has = t.tags.includes(tag)
      return on === has ? t : { ...t, tags: on ? [...t.tags, tag] : t.tags.filter((x) => x !== tag) }
    })
    ok(on ? `Tagged ${plural(list.length)} #${tag}` : `Removed #${tag} from ${plural(list.length)}`, 'sell', undo)
  }

  function remove() {
    const list = tasks.value
    if (!list.length) return
    const undo = snapshot()
    const set = new Set(list.map((t) => t.id))
    ws.tasks = ws.tasks.filter((t) => !set.has(t.id))
    const notes = list.reduce((n, t) => n + t.noteIds.length, 0)
    ok(`Deleted ${plural(list.length)}${notes ? ` · ${plural(notes, 'linked note')} kept` : ''}`, 'delete', undo)
    exit()
  }

  function duplicate() {
    const list = tasks.value
    if (!list.length) return
    const undo = snapshot()
    const now = nowStamp()
    const copies = list.map((t) => ({ ...t, id: 't' + Math.random().toString(36).slice(2, 8), done: false, end: null, history: [], rollovers: [], remId: null, created: now }))
    ws.tasks = [...ws.tasks, ...copies]
    copies.forEach((t) => ws.addLog('task_created', t.title, { k: 'task', id: t.id }, 'Duplicated'))
    ok(`Duplicated ${plural(list.length)}`, 'content_copy', undo)
    exit()
  }

  function moreMenu(e: MouseEvent) {
    ui.openMenu(e, [
      { icon: 'replay', label: 'Reopen completed', disabled: !tasks.value.some((t) => t.done), run: () => reopenOrComplete(true) },
      { icon: 'content_copy', label: 'Duplicate', disabled: !count.value, run: duplicate },
      { icon: 'calendar_month', label: 'Move to a date…', disabled: !count.value, run: pickDate },
      { sep: true },
      { icon: 'delete', label: `Delete ${plural(count.value)}`, danger: true, disabled: !count.value, run: remove },
    ])
  }
  function reopenOrComplete(reopen: boolean) {
    const list = tasks.value.filter((t) => t.done === reopen)
    if (!list.length) return
    ids.value = list.map((t) => t.id)
    complete()
  }

  return { active, ids, visible, count, tasks, allSelected, allDone, has, enter, exit, toggle, range, selectAll, complete, moveTo, moveMenu, pickDate, tagMenu, setTag, remove, duplicate, moreMenu }
})
