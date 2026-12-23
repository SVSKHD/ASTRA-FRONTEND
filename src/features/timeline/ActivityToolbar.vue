<script setup lang="ts">
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useTimeline, type TimelineFilter, type TimelineRange } from './store'

const ui = useUi()
const ws = useWorkspace()
const tl = useTimeline()

const FILTERS: [TimelineFilter, string, string][] = [
  ['all', 'apps', 'All activity'],
  ['projects', 'folder_special', 'Projects'],
  ['tasks', 'task_alt', 'Tasks'],
  ['notes', 'sticky_note_2', 'Notes'],
  ['calendar', 'event', 'Calendar'],
  ['reminders', 'notifications', 'Reminders'],
  ['agents', 'smart_toy', 'Agents'],
  ['github', 'commit', 'GitHub'],
  ['ai', 'cloud', 'Bubbles'],
  ['keys', 'key', 'Keys'],
  ['places', 'travel_explore', 'Places'],
]
const RANGES: [TimelineRange, string][] = [
  ['all', 'All time'],
  ['today', 'Today'],
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
]

function tagMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { icon: 'select_all', label: 'All tags', check: !tl.tag, run: () => (tl.tag = null) },
    { sep: true },
    ...ws.tags.map((g) => ({ icon: 'sell', label: '#' + g.id, check: tl.tag === g.id, run: () => (tl.tag = g.id) })),
  ])
}
function rangeMenu(e: MouseEvent) {
  ui.openMenu(
    e,
    RANGES.map(([k, l]) => ({ icon: 'date_range', label: l, check: tl.range === k, run: () => (tl.range = k) })),
  )
}
const extra = computed(() => [
  { i: 'sell', l: 'Filter by tag', on: !!tl.tag, run: tagMenu },
  { i: 'date_range', l: 'Date range', on: tl.range !== 'all', run: rangeMenu },
])
</script>

<template>
  <div class="flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-fill p-0.5 [scrollbar-width:none]">
    <button
      v-for="[k, i, l] in FILTERS"
      :key="k"
      :aria-label="l"
      :data-tip="l"
      class="grid h-[30px] w-9 flex-none cursor-pointer place-items-center rounded-[9px] border-0 hover:bg-hover"
      :style="{ background: tl.filter === k ? 'var(--accent-soft)' : undefined, color: tl.filter === k ? 'var(--accent)' : 'var(--text2)' }"
      @click="tl.filter = k"
    >
      <span class="ms text-[19px]">{{ i }}</span>
    </button>
  </div>
  <div class="flex-1" />
  <div class="flex flex-none gap-0.5">
    <button
      v-for="b in extra"
      :key="b.i"
      :aria-label="b.l"
      :data-tip="b.l"
      class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] border-0 hover:bg-hover"
      :style="{ background: b.on ? 'var(--accent-soft)' : undefined, color: b.on ? 'var(--accent)' : 'var(--text2)' }"
      @click="b.run"
    >
      <span class="ms text-[19px]">{{ b.i }}</span>
    </button>
  </div>
</template>
