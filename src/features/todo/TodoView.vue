<script setup lang="ts">
/**
 * The todo list for the selected day: view tools (group, filter, sort, hide
 * completed, carry-over), the integration cards, and the grouped task rows with
 * the day's reminder occurrences inline.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useActions } from '@/features/actions'
import { aiPending } from '@/features/bubbles/suggestions'
import { occurrenceDone, occurrenceTime, occursOn, recurrenceLabel } from '@/features/reminders/recurrence'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useScrollFade } from '@/composables/useScrollFade'
import { useUi, type MenuItem } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, fmtDate, fmtTime, relDate } from '@/lib/date'
import { hexA } from '@/lib/util'
import type { ISODate, Reminder, Task } from '@/types'
import { pendingTasks } from './rollover'
import { useTodo, type CardId, type TodoFilter, type TodoSort } from './store'
import { completeRem, deleteTask, linkInfo, remRowMenu, taskMenu, toggleTask, uncompleteRem } from './tasks'
import TodoRow, { type TodoRowModel } from './TodoRow.vue'
import { useTodoSelect } from './selection'

const ui = useUi()
const theme = useTheme()
const settings = useSettings()
const ws = useWorkspace()
const todo = useTodo()
const act = useActions()
const sel = useTodoSelect()

const filtered = computed(() => todo.filter !== 'all' || !!todo.tagFilter)

// ── tools ───────────────────────────────────────────────────────────────────
const FILTERS: [TodoFilter, string, string][] = [
  ['all', 'All tasks', 'list'],
  ['open', 'Open', 'radio_button_unchecked'],
  ['done', 'Completed', 'check_circle'],
  ['notes', 'With notes', 'sticky_note_2'],
  ['rem', 'With reminders', 'notifications'],
]
function filterMenu(e: MouseEvent) {
  ui.openMenu(e, [
    ...FILTERS.map(([k, l, i]) => ({ icon: i, label: l, check: todo.filter === k, run: () => (todo.filter = k) })),
    { sep: true },
    ...ws.tags.map((g) => ({ icon: 'sell', label: '#' + g.id, check: todo.tagFilter === g.id, run: () => (todo.tagFilter = todo.tagFilter === g.id ? null : g.id) })),
  ])
}
const SORTS: [TodoSort, string, string][] = [
  ['time', 'By time', 'schedule'],
  ['created', 'Recently created', 'history'],
  ['title', 'By title', 'sort_by_alpha'],
  ['status', 'Open first', 'rule'],
]
function sortMenu(e: MouseEvent) {
  ui.openMenu(e, SORTS.map(([k, l, i]) => ({ icon: i, label: l, check: todo.sort === k, run: () => (todo.sort = k) })))
}
const pend = computed(() => pendingTasks(ws.tasks).length)
const tools = computed(() => {
  const ib = (i: string, l: string, active: boolean, run: (e: MouseEvent) => void, badge = '') => ({
    i, l, run, badge, bg: active ? 'var(--accent-soft)' : 'transparent', c: active ? 'var(--accent)' : 'var(--text2)',
  })
  return [
    ib('checklist', 'Select tasks', false, () => sel.enter()),
    ib('calendar_view_day', 'Group by day', todo.group === 'day', () => (todo.group = 'day')),
    ib('sell', 'Group by tag', todo.group === 'tag', () => (todo.group = 'tag')),
    ib('filter_list', 'Filter', filtered.value, filterMenu),
    ib('swap_vert', 'Sort', todo.sort !== 'time', sortMenu),
    ib(todo.hideDone ? 'visibility_off' : 'task_alt', todo.hideDone ? 'Show completed' : 'Hide completed', todo.hideDone, () => (todo.hideDone = !todo.hideDone)),
    ib('calendar_clock', 'Carry-over tasks' + (pend.value ? ' · ' + pend.value + ' unfinished' : ''), false, () => act.openRollover(), pend.value ? String(pend.value) : ''),
  ]
})

// ── integration cards ───────────────────────────────────────────────────────
const CARD_NAME: Record<CardId, string> = { agents: 'Agents', github: 'GitHub', keys: 'ENV keys', trading: 'Trading' }
const cardDefs = computed(() => {
  const running = ws.agents.filter((a) => a.status === 'running').length
  const agErr = ws.agents.some((a) => a.status === 'failed')
  const failing = ws.repos.some((r) => r.status === 'failing')
  const kWarn = ws.keys.some((k) => k.test === 'failed' || k.exp)
  return {
    agents: { i: 'smart_toy', n: String(running), l: `Agents · ${running} running${agErr ? ' · 1 failed' : ''}`, dot: agErr ? 'var(--bad)' : running ? 'var(--ok)' : 'var(--text3)', anim: running ? 'pulse 1.8s infinite' : 'none', run: () => act.openAgents() },
    github: { i: 'commit', n: '', l: failing ? 'GitHub · 1 check failing' : 'GitHub · checks passing', dot: failing ? 'var(--bad)' : 'var(--ok)', anim: 'none', run: () => act.openGithub() },
    keys: { i: 'key', n: '', l: kWarn ? 'ENV keys · 1 needs attention' : 'ENV keys', dot: kWarn ? 'var(--warn)' : 'var(--ok)', anim: 'none', run: () => act.openKeys() },
    trading: { i: 'candlestick_chart', n: '', l: 'Open Astra trading', dot: '', anim: 'none', run: () => act.openTrade() },
  } satisfies Record<CardId, unknown>
})
const cards = computed(() => todo.cards.filter((c) => c.on).map((c) => ({ id: c.id, ...cardDefs.value[c.id] })))
let cardDrag: CardId | null = null
function cardStart(e: DragEvent, id: CardId) {
  cardDrag = id
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }
}
function customCards(e: MouseEvent) {
  const items: MenuItem[] = [
    ...todo.cards.map((c) => ({ icon: cardDefs.value[c.id].i, label: CARD_NAME[c.id], check: c.on, run: () => todo.toggleCard(c.id) })),
    { sep: true },
    { icon: 'restart_alt', label: 'Restore all cards', run: () => todo.restoreCards() },
  ]
  ui.openMenu(e, items)
}

// ── rows ────────────────────────────────────────────────────────────────────
const tagRow = (g: string) => ({ name: g, c: ws.tagCol(g) })

function taskRow(t: Task): TodoRowModel {
  const r = t.remId ? ws.reminder(t.remId) : undefined
  const rec = !!r && r.rec.freq !== 'none'
  const p = aiPending(t)
  return {
    key: t.id, isTask: true, bell: '', recB: false, stat: '', statC: '',
    title: t.title,
    desc: !t.done && t.desc && !ui.mobile ? t.desc : '',
    done: t.done,
    time: t.done && t.end ? 'Done ' + fmtTime(t.end.slice(11, 16)) : t.time ? fmtTime(t.time) : '',
    tags: t.tags.map(tagRow),
    notes: t.noteIds.length ? String(t.noteIds.length) : '',
    checks: t.checklist?.length ? `${t.checklist.filter((c) => c.d).length}/${t.checklist.length}` : '',
    checksDone: !!t.checklist?.length && t.checklist.every((c) => c.d),
    rem: r ? { icon: rec ? 'repeat' : 'notifications', label: rec ? recurrenceLabel(r) : fmtTime(r.time) } : null,
    rolled: t.rollovers.length > 0,
    rolledL: `Rolled over ${t.rollovers.length}×`,
    strike: t.done ? 'line-through' : 'none',
    tc: t.done ? 'var(--text3)' : 'var(--text)',
    ring: t.done ? 'var(--accent)' : 'var(--text3)',
    fill: t.done ? 'var(--accent)' : 'transparent',
    chk: t.done ? 'Mark as not done' : 'Mark as done',
    bubState: settings.s.aiOn ? 'idle' : 'disconnected',
    bubDot: p,
    bubL: p ? 'Bubbles has suggestions' : 'Ask Bubbles about this task',
    toggle: () => toggleTask(t.id),
    sel: sel.active ? (sel.has(t.id) ? 'on' : 'off') : null,
    hold: () => sel.enter(t.id),
    swipe: {
      right: t.done
        ? { icon: 'replay', label: 'Reopen', color: 'var(--text3)', run: () => toggleTask(t.id) }
        : { icon: 'check', label: 'Complete', color: 'var(--ok)', run: () => toggleTask(t.id) },
      left: { icon: 'delete', label: 'Delete', color: 'var(--bad)', away: true, run: () => deleteTask(t.id) },
    },
    open: (e) => {
      if (sel.active) return sel.toggle(t.id)
      if (e && (e.metaKey || e.ctrlKey)) return sel.enter(t.id)
      if (e?.shiftKey) {
        sel.enter()
        return sel.range(t.id)
      }
      act.openTask(t.id)
    },
    menu: (e) => taskMenu(e, t),
    bub: () => act.openAi(t.id),
  }
}

function remRow(r: Reminder, ds: ISODate): TodoRowModel {
  const rec = r.rec.freq !== 'none'
  const done = occurrenceDone(r, ds)
  const hr = r.rec.freq === 'hourly'
  const t = occurrenceTime(r, ds)
  const sn = !!(r.over[ds]?.time && r.over[ds].time !== r.time)
  const lk = linkInfo(r.link)
  let tags: string[] = []
  if (r.link) {
    const o = r.link.k === 'task' ? ws.task(r.link.id) : r.link.k === 'note' ? ws.note(r.link.id) : null
    if (o) tags = o.tags
  }
  return {
    key: 'rem' + r.id + ds, isTask: false,
    title: r.over[ds]?.title || r.title,
    desc: lk && !ui.mobile ? (lk.icon === 'task_alt' ? 'Task · ' : lk.icon === 'event' ? 'Event · ' : 'Note · ') + lk.label : '',
    done,
    time: hr ? 'Every ' + (r.rec.interval > 1 ? r.rec.interval + ' hours' : 'hour') + ' from ' + fmtTime(t) : fmtTime(t),
    tags: tags.map(tagRow),
    notes: '',
    rem: { icon: rec ? 'repeat' : 'notifications', label: rec ? recurrenceLabel(r) : 'One-time' },
    stat: done ? 'Done' : sn ? 'Snoozed to ' + fmtTime(t) : '',
    statC: done ? 'var(--ok)' : 'var(--warn)',
    rolled: false, rolledL: '',
    strike: done ? 'line-through' : 'none',
    tc: done ? 'var(--text3)' : 'var(--text)',
    ring: done ? 'var(--accent)' : 'transparent',
    fill: done ? 'var(--accent)' : 'var(--accent-soft)',
    bell: done ? '' : rec ? 'notifications_active' : 'notifications',
    recB: rec && !done,
    chk: done ? 'Mark not done' : rec ? 'Complete this occurrence' : 'Complete reminder',
    toggle: () => (done ? uncompleteRem(r.id, ds) : completeRem(r.id, ds)),
    sel: sel.active ? 'na' : null,
    swipe: {
      right: done
        ? { icon: 'replay', label: 'Not done', color: 'var(--text3)', run: () => uncompleteRem(r.id, ds) }
        : { icon: 'check', label: rec ? 'Done today' : 'Complete', color: 'var(--ok)', run: () => completeRem(r.id, ds) },
    },
    open: () => act.openReminder(r.id, ds),
    menu: (e) => remRowMenu(e, r, ds, done),
  }
}

interface GroupModel {
  key: string
  label: string
  sub: string
  dot: string
  lc: string
  count: string
  none: string
  rows: TodoRowModel[]
}

const view = computed(() => {
  const ds = ui.selDate
  const f = todo.filter
  const tf = todo.tagFilter
  const pass = (t: Task) =>
    !(todo.hideDone && t.done) &&
    (f === 'all' || (f === 'open' && !t.done) || (f === 'done' && t.done) || (f === 'notes' && t.noteIds.length > 0) || (f === 'rem' && !!t.remId)) &&
    (!tf || t.tags.includes(tf))
  const srt: Record<TodoSort, (a: Task, b: Task) => number> = {
    time: (a, b) => (a.time || '99').localeCompare(b.time || '99'),
    created: (a, b) => b.created.localeCompare(a.created),
    title: (a, b) => a.title.localeCompare(b.title),
    status: (a, b) => +a.done - +b.done || (a.time || '99').localeCompare(b.time || '99'),
  }
  const list = ws.tasks.filter((t) => t.scheduled === ds).filter(pass).sort(srt[todo.sort])

  const raw: { key: string; label: string; sub?: string; dot?: string; items: Task[]; lc: string }[] = []
  if (todo.group === 'day') raw.push({ key: 'd' + ds, label: relDate(ds), sub: fmtDate(ds), items: list, lc: 'var(--text)' })
  else {
    const map: Record<string, Task[]> = {}
    list.forEach((t) => (t.tags.length ? t.tags : ['_none']).forEach((g) => (map[g] = map[g] || []).push(t)))
    Object.keys(map)
      .sort((a, b) => (a === '_none' ? 1 : b === '_none' ? -1 : a.localeCompare(b)))
      .forEach((g) => raw.push({ key: 't' + g, label: g === '_none' ? 'Untagged' : '#' + g, dot: g === '_none' ? 'var(--text3)' : ws.tagCol(g), items: map[g], lc: 'var(--text)' }))
  }

  // reminders occurring today (those linked to a task shown here are represented by the task)
  const visIds = new Set(ws.tasks.filter((t) => t.scheduled === ds).map((t) => t.id))
  const remPass = (r: Reminder) => {
    const dn = occurrenceDone(r, ds)
    if (todo.hideDone && dn) return false
    if ((f === 'open' && dn) || (f === 'done' && !dn) || f === 'notes') return false
    if (tf) {
      const o = r.link && (r.link.k === 'task' ? ws.task(r.link.id) : r.link.k === 'note' ? ws.note(r.link.id) : null)
      if (!o || !o.tags.includes(tf)) return false
    }
    return true
  }
  const k = (r: Reminder) => (r.rec.freq === 'hourly' ? '00:00' : occurrenceTime(r, ds))
  const rems = ws.reminders
    .filter((r) => !r.paused && occursOn(r, ds) && !(r.link?.k === 'task' && visIds.has(r.link.id)))
    .sort((a, b) => k(a).localeCompare(k(b)))
    .filter(remPass)
  const total = list.length + rems.length

  const groups: GroupModel[] = raw.map((g) => ({
    key: g.key, label: g.label, sub: g.sub || '', dot: g.dot || '', lc: g.lc,
    count: g.items.filter((t) => t.done).length + '/' + g.items.length,
    none: g.items.length ? '' : 'No tasks on this date',
    rows: g.items.map(taskRow),
  }))
  if (rems.length) {
    const rows = rems.map((r) => remRow(r, ds))
    groups.push({
      key: 'rems', label: 'Reminders', sub: rems.some((r) => r.rec.freq !== 'none') ? 'Includes recurring occurrences' : '', dot: '', lc: 'var(--text)',
      count: rows.filter((x) => x.done).length + '/' + rows.length, none: '', rows,
    })
  }
  return { groups, total }
})

const state = computed(() => {
  const demo = todo.demo
  const total = view.value.total
  return { loading: demo === 'loading', error: demo === 'error', empty: demo === 'empty' || (demo === 'normal' && !total), ready: demo === 'normal' && total > 0 }
})
const emptyT = computed(() => (filtered.value ? 'No tasks match this filter' : 'Nothing planned for ' + (ui.selDate === TODAY ? 'today' : relDate(ui.selDate))))
const emptyS = computed(() => (filtered.value ? 'Clear the filter to see everything.' : 'Type /n and a title to add one. Add #tag or a time like 4pm.'))
const skel = [1, 2, 3, 4, 5, 6].map((i) => (40 + ((i * 37) % 45)) + '%')

// sleeping Bubbles with drifting bubbles
const still = computed(() => theme.still || !!(theme.theme as { staticBub?: boolean }).staticBub)
const floaters = computed(() =>
  [[-64, -14, 5, 0], [60, -40, 4, 1.4], [70, 18, 3, 2.4], [-74, 28, 3.5, 0.8]].map((b, i) => ({
    left: `calc(50% + ${b[0]}px)`, top: `calc(50% + ${b[1]}px)`, width: b[2] * 2 + 'px', height: b[2] * 2 + 'px', borderRadius: '50%',
    background: `radial-gradient(circle at 32% 30%, rgba(255,255,255,.9) 0 14%, rgba(255,255,255,.06) 34%, ${hexA(theme.tint.rim[i % 3], 0.5)} 88%, transparent 100%)`,
    boxShadow: 'inset 0 0 0 .6px rgba(255,255,255,.55)',
    animation: still.value ? 'none' : `bDrift ${(3.4 + i * 0.8).toFixed(1)}s ease-in-out ${-b[3]}s infinite`,
  })),
)

const dayAnim = computed(() => {
  const m = theme.motion
  const d = ui.dayDir
  if (!m || !d) return 'none'
  return `${d > 0 ? 'scrInR' : 'scrInL'} ${(0.42 * m).toFixed(2)}s cubic-bezier(.2,.9,.25,1) both`
})

const el = ref<HTMLElement | null>(null)
const sc = useScrollFade(el)

// the selectable rows on screen, in order (tag grouping can show a task twice)
watch(
  () =>
    state.value.ready
      ? [...new Set(view.value.groups.filter((g) => !todo.collapsed[g.key]).flatMap((g) => g.rows.filter((r) => r.isTask).map((r) => r.key)))]
      : [],
  (v) => (sel.visible = v),
  { immediate: true },
)
function onKey(e: KeyboardEvent) {
  if (!sel.active || ui.tab !== 'todo' || ui.stack.length || ui.menu) return
  const tg = e.target as HTMLElement | null
  if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return
  if (e.key === 'Escape') sel.exit()
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
    e.preventDefault()
    sel.selectAll()
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const selTitle = computed(() => (sel.count ? `${sel.count} selected` : 'Select tasks'))
</script>

<template>
  <div class="flex h-full flex-col">
    <!-- selection header (same height as the tools row, so nothing moves) -->
    <div v-if="sel.active" class="sel-head flex flex-none items-center gap-2 px-2.5 pb-0.5 pt-2">
      <button class="sel-pill" @click="sel.exit()">Cancel</button>
      <span class="min-w-0 flex-1 truncate text-center font-[650]" aria-live="polite">{{ selTitle }}</span>
      <button class="sel-pill" :disabled="!sel.visible.length" @click="sel.selectAll()">{{ sel.allSelected ? 'Deselect all' : 'Select all' }}</button>
    </div>
    <div v-else class="flex flex-none items-center gap-1.5 overflow-x-auto px-2.5 pb-0.5 pt-2 [scrollbar-width:none]">
      <div class="flex flex-none gap-0.5">
        <button
          v-for="b in tools"
          :key="b.i + b.l"
          :aria-label="b.l"
          :data-tip="b.l"
          class="relative grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] border-0 hover:!bg-hover"
          :style="{ background: b.bg, color: b.c }"
          @click="b.run($event)"
        >
          <span class="ms text-[20px]">{{ b.i }}</span>
          <span
            v-if="b.badge"
            class="absolute right-px top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-lg bg-accent px-1 text-[10px] font-bold text-on-accent"
            >{{ b.badge }}</span
          >
        </button>
      </div>
      <div class="min-w-1.5 flex-1" />
      <div class="flex flex-none items-center gap-1.5">
        <button
          v-for="c in cards"
          :key="c.id"
          draggable="true"
          :aria-label="c.l"
          :data-tip="c.l"
          class="flex h-[34px] flex-none cursor-pointer items-center gap-1.5 rounded-[17px] border border-line bg-fill pl-2.5 pr-3 text-text shadow-hl transition-[background,transform] duration-150 hover:bg-hover active:scale-[.97]"
          @dragstart="cardStart($event, c.id)"
          @dragover.prevent
          @drop.prevent="todo.moveCard(cardDrag, c.id)"
          @click="c.run()"
        >
          <span class="ms text-[19px]">{{ c.i }}</span>
          <span v-if="c.dot" class="h-[7px] w-[7px] flex-none rounded-full" :style="{ background: c.dot, animation: c.anim }" />
          <span v-if="c.n" class="text-[.82em] font-[650] tabular-nums">{{ c.n }}</span>
        </button>
        <button
          aria-label="Customize cards"
          data-tip="Show, hide or restore cards"
          class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"
          @click="customCards"
        >
          <span class="ms text-[19px]">tune</span>
        </button>
      </div>
    </div>

    <div class="relative min-h-0 flex-1">
      <div
        ref="el"
        tabindex="0"
        aria-label="Tasks"
        class="h-full overflow-y-auto px-1.5 pt-1.5 outline-none [scrollbar-width:none]"
        :class="sel.active ? 'pb-[92px]' : 'pb-9'"
        :style="{ maskImage: sc.mask(), WebkitMaskImage: sc.mask() }"
        @scroll.passive="sc.check"
      >
        <div :key="ui.selDate + todo.group" :style="{ animation: dayAnim }">
          <div v-if="state.loading" aria-busy="true" class="flex flex-col gap-1 px-2 py-2.5">
            <div v-for="(w, i) in skel" :key="i" class="flex items-center gap-3 px-2 py-3" style="animation: skel 1.4s infinite">
              <span class="h-[22px] w-[22px] rounded-full bg-fill" />
              <div class="flex flex-1 flex-col gap-1.5">
                <span class="h-3 rounded-md bg-fill" :style="{ width: w }" />
                <span class="h-[9px] w-[30%] rounded-[5px] bg-fill" />
              </div>
            </div>
          </div>

          <div v-if="state.error" class="flex h-[80%] flex-col items-center justify-center gap-2.5 p-6 text-center">
            <span class="ms text-[40px] text-bad">cloud_off</span>
            <div class="font-[650]">Couldn’t load tasks</div>
            <div class="max-w-[300px] text-[.88em] text-text2">The local database didn’t respond. Your changes are queued and will sync when it’s back.</div>
            <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-4 font-semibold text-on-accent" @click="todo.demo = 'normal'">Retry</button>
          </div>

          <div v-if="state.empty" class="flex flex-col items-center justify-center gap-1.5 px-6 py-8 text-center">
            <template v-if="!filtered">
              <div class="relative grid h-[124px] w-[200px] place-items-center">
                <span v-for="(s, i) in floaters" :key="i" class="absolute" :style="s" />
                <BubblesMascot :size="116" state="sleeping" :still="still" />
              </div>
              <div class="mt-1 text-[1.12em] font-[650] tracking-[-.01em]">Nothing scheduled.</div>
              <div class="text-[.9em] text-text2">Enjoy a little breathing room.</div>
              <span class="mt-2 inline-flex h-7 items-center gap-1.5 rounded-[14px] bg-fill px-3 text-[.78em] text-text2"
                ><span class="font-mono font-semibold text-accent">/n</span>adds a task to this date</span
              >
            </template>
            <template v-else>
              <span class="ms text-[44px] text-text3">filter_alt_off</span>
              <div class="text-[1.05em] font-[650]">{{ emptyT }}</div>
              <div class="max-w-[320px] text-[.88em] text-text2 [text-wrap:pretty]">{{ emptyS }}</div>
              <button class="mt-1.5 h-[34px] cursor-pointer rounded-[17px] border-0 bg-fill px-3.5 font-medium" @click="todo.clearFilter()">Clear filter</button>
            </template>
          </div>

          <template v-if="state.ready">
            <section v-for="g in view.groups" :key="g.key" class="mb-1 flex flex-col">
              <button
                :aria-expanded="!todo.collapsed[g.key]"
                class="flex min-w-0 cursor-pointer items-center gap-2 border-0 bg-transparent px-2.5 pb-1.5 pt-2.5 text-left text-text2"
                @click="todo.toggleGroup(g.key)"
              >
                <span class="ms text-[20px] transition-transform duration-theme" :style="{ transform: `rotate(${todo.collapsed[g.key] ? '-90deg' : '0deg'})` }"
                  >expand_more</span
                >
                <span v-if="g.dot" class="h-2 w-2 flex-none rounded-full" :style="{ background: g.dot }" />
                <span class="whitespace-nowrap text-[.95em] font-[650]" :style="{ color: g.lc }">{{ g.label }}</span>
                <span v-if="g.sub" class="truncate text-[.8em] text-text3">{{ g.sub }}</span>
                <span class="ml-auto text-[.8em] tabular-nums text-text3">{{ g.count }}</span>
              </button>
              <div v-if="!todo.collapsed[g.key]" class="flex flex-col" style="animation: fadeIn 0.2s">
                <TodoRow v-for="r in g.rows" :key="r.key" :r="r" />
                <div v-if="g.none" class="pb-2.5 pl-[46px] pr-3 pt-1.5 text-[.86em] text-text3">{{ g.none }}</div>
              </div>
            </section>
          </template>
        </div>
      </div>
      <button v-if="sc.up.value" aria-label="Scroll up" class="todo-arrow top-1.5" @click="sc.goUp">
        <span class="ms text-[18px]">keyboard_arrow_up</span>
      </button>
      <button v-if="sc.down.value && !sel.active" aria-label="Scroll down" class="todo-arrow bottom-1.5" @click="sc.goDown">
        <span class="ms text-[18px]">keyboard_arrow_down</span>
      </button>

      <!-- bulk actions: a floating glass bar that springs up from the bottom of the list -->
      <Transition name="selbar">
        <div v-if="sel.active" role="toolbar" aria-label="Selected tasks" class="sel-bar glass-strong">
          <button class="sel-act" :disabled="!sel.count" @click="sel.complete()">
            <span class="ms">{{ sel.allDone ? 'replay' : 'check_circle' }}</span>{{ sel.allDone ? 'Reopen' : 'Complete' }}
          </button>
          <button class="sel-act" :disabled="!sel.count" @click="sel.moveMenu($event)"><span class="ms">event_upcoming</span>Move</button>
          <button class="sel-act" :disabled="!sel.count || !ws.tags.length" @click="sel.tagMenu($event)"><span class="ms">sell</span>Tag</button>
          <button class="sel-act danger" :disabled="!sel.count" @click="sel.remove()"><span class="ms">delete</span>Delete</button>
          <button class="sel-act" :disabled="!sel.count" @click="sel.moreMenu($event)"><span class="ms">more_horiz</span>More</button>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.sel-head {
  min-height: 44px;
  animation: fadeIn 0.2s;
}
.sel-pill {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.sel-pill:disabled {
  opacity: 0.45;
}
.sel-bar {
  /* a floating bar over the list needs its own blur (nested glass is flattened elsewhere) */
  backdrop-filter: var(--glass-filter) !important;
  -webkit-backdrop-filter: var(--glass-filter) !important;
  box-shadow: var(--edge), var(--shadow);
  /* opaque base under the glass: labels stay readable over the list even where blur is unavailable */
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg) !important;
  position: absolute;
  left: 50%;
  bottom: 10px;
  z-index: 4;
  display: flex;
  gap: 2px;
  padding: 5px;
  width: min(440px, calc(100% - 16px));
  border-radius: 24px;
  transform: translateX(-50%);
}
.sel-act {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 6px 2px 5px;
  border: 0;
  border-radius: 19px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.72em;
  font-weight: 600;
  cursor: pointer;
}
.sel-act .ms {
  font-size: 23px;
  color: var(--accent);
}
.sel-act.danger,
.sel-act.danger .ms {
  color: var(--bad);
}
.sel-act:disabled {
  opacity: 0.38;
  cursor: default;
}
.sel-act:not(:disabled):hover {
  background: var(--hover);
}
.selbar-enter-active {
  transition:
    transform 0.5s var(--ease-spring, ease),
    opacity 0.2s;
}
.selbar-leave-active {
  transition:
    transform 0.22s ease-in,
    opacity 0.2s;
}
.selbar-enter-from,
.selbar-leave-to {
  opacity: 0;
  transform: translate(-50%, 120%);
}
.todo-arrow {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: 34px;
  height: 22px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background: var(--glass-strong);
  display: grid;
  place-items: center;
  cursor: pointer;
  color: var(--text2);
  z-index: 3;
  animation: fadeIn 0.2s;
}
</style>
