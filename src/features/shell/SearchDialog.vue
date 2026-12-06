<script setup lang="ts">
/** Search everything (⌘K): tasks, notes, reminders, events, timeline, repos, agents and tags. Secrets are never searched. */
import { useTodo } from '@/features/todo/store'
import { computed, onMounted, ref } from 'vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useWorkspace } from '@/stores/workspace'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { TIMELINE_TYPES } from '@/data/seed'
import { fmtDate, fmtStamp, fmtTime, relDate } from '@/lib/date'
import { stripHtml } from '@/lib/util'
import { recurrenceLabel } from '@/features/reminders/recurrence'
import type { Note } from '@/types'
import { useShell } from './store'

const props = defineProps<{ q?: string }>()
const ui = useUi()
const theme = useTheme()
const ws = useWorkspace()
const shell = useShell()
const act = useActions()

const q = ref(props.q || '')
const input = ref<HTMLInputElement | null>(null)
onMounted(() => input.value?.focus())

const mdPlain = (s?: string) =>
  String(s || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/[#>*_`~|]|\[TOC\]/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/:::details|:::/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const noteText = (n: Note) => (n.kind === 'md' ? mdPlain(n.md) : stripHtml(n.body))

interface Hit {
  key: string
  i: string
  title: string
  sub: string
  open: () => void
}
interface HitGroup {
  key: string
  label: string
  items: Hit[]
}

/** Opening a result remembers the query. */
const go = (fn: () => void) => () => {
  shell.remember(q.value)
  fn()
}

const groups = computed<HitGroup[]>(() => {
  const s = q.value.trim().toLowerCase()
  const G: HitGroup[] = []
  if (!s) return G
  const m = (t?: string | null) => (t || '').toLowerCase().includes(s)
  const add = (key: string, label: string, items: Hit[]) => {
    if (items.length) G.push({ key, label, items: items.slice(0, 6) })
  }
  add('t', 'Tasks', ws.tasks.filter((t) => m(t.title) || m(t.desc) || t.tags.some(m)).map((t) => ({
    key: t.id, i: t.done ? 'check_circle' : 'radio_button_unchecked', title: t.title,
    sub: relDate(t.scheduled) + (t.tags.length ? ' · #' + t.tags.join(' #') : ''), open: go(() => act.openTask(t.id)),
  })))
  add('n', 'Notes', ws.notes.filter((n) => m(n.title) || m(noteText(n)) || n.tags.some(m)).map((n) => ({
    key: n.id, i: n.kind === 'md' ? 'markdown' : 'sticky_note_2', title: n.title || 'Untitled note',
    sub: noteText(n).slice(0, 60), open: go(() => act.openNote(n.id)),
  })))
  add('r', 'Reminders', ws.reminders.filter((r) => m(r.title)).map((r) => ({
    key: r.id, i: r.rec.freq !== 'none' ? 'repeat' : 'notifications', title: r.title,
    sub: r.rec.freq !== 'none' ? recurrenceLabel(r) : fmtDate(r.date) + ', ' + fmtTime(r.time), open: go(() => act.openReminder(r.id, null)),
  })))
  add('e', 'Events', ws.events.filter((e) => m(e.title)).map((e) => ({
    key: e.id, i: 'event', title: e.title, sub: fmtDate(e.date), open: go(() => act.openEvent(e.id)),
  })))
  add('l', 'Timeline', ws.log.filter((l) => m(l.title) || m(l.meta)).map((l) => ({
    key: l.id, i: TIMELINE_TYPES[l.type]?.i || 'history', title: (TIMELINE_TYPES[l.type]?.v || '') + ' · ' + l.title,
    sub: fmtStamp(l.at), open: go(() => l.ref && act.openRef(l.ref)),
  })))
  add('g', 'Repositories', ws.repos.filter((r) => m(r.name)).map((r) => ({
    key: r.id, i: 'commit', title: r.owner + '/' + r.name, sub: r.vis + ' · ' + r.upd, open: go(() => act.openRef({ k: 'repo', id: r.id })),
  })))
  add('a', 'Agents', ws.agents.filter((a) => m(a.name) || m(a.type)).map((a) => ({
    key: a.id, i: 'smart_toy', title: a.name, sub: a.type + ' · ' + a.status, open: go(() => act.openRef({ k: 'agent', id: a.id })),
  })))
  add('x', 'Tags', ws.tags.filter((g) => m(g.id)).map((g) => ({
    key: g.id, i: 'sell', title: '#' + g.id, sub: ws.tasks.filter((t) => t.tags.includes(g.id)).length + ' tasks',
    open: go(() => {
      ui.close('search')
      ui.setTab('todo')
      const todo = useTodo()
      todo.group = 'tag'
      todo.tagFilter = g.id
    }),
  })))
  return G
})

const idle = computed(() => !q.value.trim())
const anim = computed(() => (theme.motion ? `dlgIn ${(0.26 * theme.motion).toFixed(2)}s cubic-bezier(.2,.9,.25,1.2)` : 'none'))
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
</script>

<template>
  <div
    class="absolute inset-0 flex items-start justify-center bg-scrim"
    :style="{ zIndex: ui.zOf('search'), padding: ui.mobile ? '0' : '24px', paddingTop: '72px', animation: 'fadeIn .2s' }"
    @click="onBackdrop"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      class="glass-strong flex max-h-[calc(100%-40px)] w-[min(620px,100%)] flex-col overflow-hidden rounded-r1"
      :style="{ animation: anim }"
    >
      <label class="flex h-[54px] flex-none items-center gap-2.5 border-b border-sep px-4">
        <span class="ms text-[22px] text-text3">search</span>
        <input
          autocomplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-form-type="other"
         
          ref="input"
          v-model="q"
          aria-label="Search everything"
          placeholder="Search tasks, notes, reminders, events, repos, agents"
          class="min-w-0 flex-1 border-0 bg-transparent text-[1.02em]"
        />
        <button aria-label="Close" class="cursor-pointer rounded-md border-0 bg-fill px-[7px] py-[3px] text-[.72em] text-text2" @click="ui.close('search')">esc</button>
      </label>
      <ScrollArea content-class="p-2">
        <div v-if="idle" class="px-3 pb-2 pt-4 text-[.86em] text-text3">
          Searches tasks, tags, notes and Markdown, events, reminders, Timeline, agents and repositories. Secrets are never searched.
        </div>
        <div v-if="idle && shell.recent.length" class="flex flex-wrap gap-1.5 px-3 pb-3 pt-1">
          <button
            v-for="r in shell.recent"
            :key="r"
            class="flex h-7 cursor-pointer items-center gap-[5px] rounded-[14px] border-0 bg-fill px-2.5 text-[.8em]"
            @click="q = r"
          >
            <span class="ms text-[15px] text-text3">history</span>{{ r }}
          </button>
        </div>
        <div v-if="!idle && !groups.length" class="px-3 py-[22px] text-[.86em] text-text3">No results</div>
        <div v-for="g in groups" :key="g.key" class="mb-1.5 flex flex-col">
          <span class="px-2.5 pb-1 pt-2 text-[.74em] font-[650] text-text3">{{ g.label }}</span>
          <button
            v-for="it in g.items"
            :key="it.key"
            class="flex min-w-0 cursor-pointer items-center gap-3 rounded-[10px] border-0 bg-transparent px-2.5 py-[9px] text-left hover:bg-hover"
            @click="it.open"
          >
            <span class="ms flex-none text-[19px] text-accent">{{ it.i }}</span>
            <span class="min-w-0 flex-1 truncate text-[.92em]">{{ it.title }}</span>
            <span class="max-w-[40%] truncate text-[.76em] text-text3">{{ it.sub }}</span>
          </button>
        </div>
      </ScrollArea>
    </div>
  </div>
</template>
