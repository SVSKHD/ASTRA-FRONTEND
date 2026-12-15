<script setup lang="ts">
import { computed } from 'vue'
import { useActions } from '@/features/actions'
import { useTheme } from '@/stores/theme'
import { useWorkspace } from '@/stores/workspace'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { TIMELINE_TYPES } from '@/data/seed'
import { CATEGORY_HUE } from '@/theme/themes'
import { TODAY, addDays, fmtDate, fmtTime, relDate } from '@/lib/date'
import { tagColor, tagSoft } from '@/lib/util'
import type { LogEntry } from '@/types'
import { useTimeline } from './store'

const ws = useWorkspace()
const theme = useTheme()
const tl = useTimeline()
const act = useActions()

const RANGE_DAYS = { today: 0, '7': 6, '30': 29 } as const

function pass(l: LogEntry) {
  if (tl.range !== 'all' && l.at.slice(0, 10) < addDays(TODAY, -RANGE_DAYS[tl.range])) return false
  if (tl.tag) {
    const r = l.ref
    if (!r) return false
    const o = r.k === 'task' ? ws.task(r.id) : r.k === 'note' ? ws.note(r.id) : null
    if (!o || !o.tags.includes(tl.tag)) return false
  }
  return true
}

interface Item {
  key: string
  icon: string
  c: string
  bg: string
  verb: string
  title: string
  meta: string
  time: string
  rec: boolean
  ref: LogEntry['ref']
  line: boolean
}
interface Group {
  key: string
  label: string
  sub: string
  items: Item[]
}

const groups = computed(() => {
  const f = tl.filter
  const dk = theme.dark
  const items = ws.log
    .filter((l) => TIMELINE_TYPES[l.type] && (f === 'all' || TIMELINE_TYPES[l.type].c === f) && pass(l))
    .sort((a, b) => b.at.localeCompare(a.at))
  const out: Group[] = []
  let cur: Group | null = null
  for (const l of items) {
    const d = l.at.slice(0, 10)
    if (!cur || cur.key !== d) {
      cur = { key: d, label: relDate(d), sub: d === TODAY || d === addDays(TODAY, -1) || d === addDays(TODAY, 1) ? fmtDate(d) : '', items: [] }
      out.push(cur)
    }
    const tt = TIMELINE_TYPES[l.type]
    const h = CATEGORY_HUE[tt.c]
    const rr = l.ref && l.ref.k === 'rem' ? ws.reminder(l.ref.id) : null
    cur.items.push({
      key: l.id, icon: tt.i, c: tagColor(h, dk), bg: tagSoft(h, dk), verb: tt.v, title: l.title, meta: l.meta,
      time: fmtTime(l.at.slice(11, 16)), rec: !!(rr && rr.rec.freq !== 'none'), ref: l.ref, line: true,
    })
  }
  out.forEach((g) => (g.items[g.items.length - 1].line = false))
  return out
})

function open(ref: LogEntry['ref']) {
  if (ref) act.openRef(ref)
}
</script>

<template>
  <div class="relative flex h-full flex-col">
    <ScrollArea content-class="outline-none px-3 pt-2.5 pb-10">
      <div v-if="!groups.length" class="px-5 py-20 text-center text-text3">No activity for this filter</div>
      <div v-for="g in groups" :key="g.key" class="mb-2.5 flex flex-col">
        <div class="flex items-baseline gap-2 px-1.5 py-2">
          <span class="font-[650]">{{ g.label }}</span>
          <span class="text-[.8em] text-text3">{{ g.sub }}</span>
        </div>
        <button
          v-for="it in g.items"
          :key="it.key"
          class="relative flex min-w-0 cursor-pointer items-start gap-3 rounded-r2 border-0 bg-transparent py-2 pl-1.5 pr-2 text-left hover:bg-hover"
          @click="open(it.ref)"
        >
          <span class="absolute bottom-[-8px] left-[21px] top-10 w-[1.5px] bg-sep" :style="{ opacity: it.line ? 1 : 0 }" />
          <span class="grid h-8 w-8 flex-none place-items-center rounded-full" :style="{ background: it.bg, color: it.c }">
            <span class="ms text-[18px]">{{ it.icon }}</span>
          </span>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5 pt-px">
            <div class="flex min-w-0 items-center gap-1.5">
              <span class="flex-none text-[.78em] font-semibold text-text2">{{ it.verb }}</span>
              <span class="truncate text-[.92em]">{{ it.title }}</span>
              <span v-if="it.rec" aria-label="Recurring" class="ms flex-none text-[14px] text-text3">repeat</span>
            </div>
            <span v-if="it.meta" class="truncate text-[.8em] text-text3">{{ it.meta }}</span>
          </div>
          <span class="flex-none pt-[3px] text-[.76em] tabular-nums text-text3">{{ it.time }}</span>
        </button>
      </div>
    </ScrollArea>
  </div>
</template>
