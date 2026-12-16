<script setup lang="ts">
/**
 * Month view: only the weeks the month needs (4–6 rows), tall day tiles with as many chips as fit,
 * a done/total task count per day, and drag and drop between days (mouse, or hold and drag on
 * touch; see monthDrag.ts). Tiles keep a minimum height; a short screen scrolls instead of shrinking them.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { DOW, TODAY, addDays, fmtDate, parseISO, toISO } from '@/lib/date'
import { chip, createMenu, itemsOn, openAgenda } from './items'
import { useCalendar } from './store'
import { useMonthDrag } from './monthDrag'
import CalChip from './CalChip.vue'

const ui = useUi()
const ws = useWorkspace()
const cal = useCalendar()
const drag = useMonthDrag()
const root = ref<HTMLElement | null>(null)
const ch = ref(560)
let ro: ResizeObserver | undefined
onMounted(() => {
  const m = () => (ch.value = root.value?.clientHeight || ch.value)
  m()
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(m)
    ro.observe(root.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())

const mob = computed(() => ui.mobile)
const wd = computed(() => [0, 1, 2, 3, 4, 5, 6].map((i) => (i + cal.weekStart) % 7).map((d) => ({ l: mob.value ? DOW[d][0] : DOW[d], we: d === 0 || d === 6 })))
const HEAD = 34
/** minimum tile height: bigger tiles, the grid scrolls on short screens */
const MIN_ROW = computed(() => (mob.value ? 78 : 112))
const CHIP_H = computed(() => (mob.value ? 17 : 24))

const grid = computed(() => {
  const ad = parseISO(cal.anchor)
  const first = new Date(ad.getFullYear(), ad.getMonth(), 1)
  const lead = (first.getDay() - cal.weekStart + 7) % 7
  const daysIn = new Date(ad.getFullYear(), ad.getMonth() + 1, 0).getDate()
  const rows = Math.ceil((lead + daysIn) / 7)
  const start = addDays(toISO(first), -lead)
  const rowH = Math.max(MIN_ROW.value, (ch.value - HEAD) / rows)
  const max = Math.max(1, Math.floor((rowH - (mob.value ? 26 : 36)) / CHIP_H.value))
  const cells = []
  for (let i = 0; i < rows * 7; i++) {
    const ds = addDays(start, i)
    const dt = parseISO(ds)
    const its = itemsOn(ds)
    const fits = its.length <= max ? its.length : max - 1
    const show = its.slice(0, fits)
    const more = its.length - show.length
    const tasks = ws.tasks.filter((t) => t.scheduled === ds)
    const done = tasks.filter((t) => t.done).length
    const dow = dt.getDay()
    cells.push({
      ds,
      num: dt.getDate(),
      first: dt.getDate() === 1,
      mon: dt.toLocaleDateString([], { month: 'short' }),
      aria: fmtDate(ds) + ', ' + its.length + ' item' + (its.length === 1 ? '' : 's') + (tasks.length ? `, ${done} of ${tasks.length} tasks done` : ''),
      inMonth: dt.getMonth() === ad.getMonth(),
      today: ds === TODAY,
      sel: ds === cal.sel,
      past: ds < TODAY,
      weekend: dow === 0 || dow === 6,
      over: cal.dragOver === ds,
      lastCol: i % 7 === 6,
      lastRow: i >= (rows - 1) * 7,
      tasks: tasks.length,
      done,
      items: show.map((it) => ({ it, ch: { ...chip(it, ds, mob.value), fs: mob.value ? '10.5px' : '12.5px' } })),
      more: more ? (mob.value ? '+' + more : '+' + more + ' more') : '',
    })
  }
  return { rows, rowH, cells }
})

function cellClick(e: MouseEvent, ds: string) {
  createMenu(e, ds, null)
}
</script>

<template>
  <div ref="root" class="h-full overflow-y-auto overscroll-contain [scrollbar-width:thin]">
    <div
      class="cal-m grid grid-cols-[repeat(7,minmax(0,1fr))]"
      :style="{ gridTemplateRows: `${HEAD}px repeat(${grid.rows}, ${grid.rowH}px)` }"
      @pointerdown="drag.down"
    >
      <div v-for="(w, i) in wd" :key="i" class="cal-m-head" :class="{ we: w.we }">{{ w.l }}</div>
      <div
        v-for="c in grid.cells"
        :key="c.ds"
        :data-cal-day="c.ds"
        class="cal-m-day"
        :class="{ out: !c.inMonth, today: c.today, sel: c.sel && !c.today, over: c.over, we: c.weekend, lastCol: c.lastCol, lastRow: c.lastRow }"
        @click="cellClick($event, c.ds)"
      >
        <div class="flex flex-none items-center gap-1">
          <button :aria-label="c.aria" class="cal-m-num" @click.stop="openAgenda(c.ds)">
            <template v-if="c.first && !mob">{{ c.mon }}&nbsp;</template>{{ c.num }}
          </button>
          <span class="flex-1" />
          <span
            v-if="c.tasks"
            class="cal-m-count"
            :class="{ all: c.done === c.tasks }"
            :aria-label="`${c.done} of ${c.tasks} tasks done`"
            :data-tip="`${c.done} of ${c.tasks} task${c.tasks === 1 ? '' : 's'} done`"
          >
            <span v-if="!mob" class="ms" aria-hidden="true">{{ c.done === c.tasks ? 'task_alt' : 'radio_button_unchecked' }}</span>{{ mob ? c.tasks - c.done || '✓' : `${c.done}/${c.tasks}` }}
          </span>
        </div>
        <div class="flex min-h-0 flex-col gap-[3px]">
          <CalChip v-for="x in c.items" :key="x.ch.key" :chip="x.ch" :item="x.it" :ds="c.ds" full />
          <button v-if="c.more" class="cal-m-more" :aria-label="'Show all items on ' + c.ds" @click.stop="openAgenda(c.ds)">{{ c.more }}</button>
        </div>
        <span v-if="c.over" class="cal-m-drop" aria-hidden="true"><span class="ms text-[15px]">move_down</span>{{ mob ? '' : 'Move here' }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cal-m {
  min-height: 100%;
}
.cal-m-head {
  display: flex;
  align-items: center;
  justify-content: center;
  border-bottom: 1px solid var(--sep);
  font-size: 0.74em;
  font-weight: 650;
  letter-spacing: 0.02em;
  color: var(--text3);
}
.cal-m-head.we {
  color: color-mix(in srgb, var(--text3) 70%, transparent);
}
.cal-m-day {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 4px;
  overflow: hidden;
  padding: 6px 6px 5px;
  border-right: 1px solid var(--sep);
  border-bottom: 1px solid var(--sep);
  cursor: cell;
  transition:
    background-color 0.18s,
    box-shadow 0.18s;
}
.cal-m-day.lastCol {
  border-right: 0;
}
.cal-m-day.lastRow {
  border-bottom: 0;
}
.cal-m-day.we {
  background: color-mix(in srgb, var(--fill) 45%, transparent);
}
.cal-m-day.out > * {
  opacity: 0.42;
}
.cal-m-day.today {
  background: color-mix(in srgb, var(--accent) 9%, transparent);
}
.cal-m-day.sel {
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 70%, transparent);
}
.cal-m-day.over {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 2px var(--accent);
}
@media (hover: hover) {
  .cal-m-day:not(.over):hover {
    background: var(--hover);
  }
}
.cal-m-num {
  height: 26px;
  min-width: 26px;
  padding: 0 7px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: var(--text);
  font-size: 0.86em;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.cal-m-day.today .cal-m-num {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 750;
}
.cal-m-num:hover {
  filter: brightness(0.95);
}
.cal-m-count {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px 0 5px;
  border-radius: 10px;
  background: var(--fill);
  color: var(--text2);
  font-size: 0.72em;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.cal-m-count .ms {
  font-size: 13px;
}
.cal-m-count.all {
  color: var(--ok);
  background: color-mix(in srgb, var(--ok) 14%, transparent);
}
.cal-m-more {
  align-self: flex-start;
  padding: 1px 7px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text2);
  font-size: 0.74em;
  font-weight: 650;
  cursor: pointer;
}
.cal-m-more:hover {
  color: var(--accent);
  background: var(--fill);
}
.cal-m-drop {
  position: absolute;
  right: 6px;
  bottom: 5px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px 2px 6px;
  border-radius: 10px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 0.72em;
  font-weight: 650;
  pointer-events: none;
  animation: fadeIn 0.15s;
}
@media (max-width: 719px) {
  .cal-m-day {
    gap: 3px;
    padding: 4px 3px;
  }
  .cal-m-num {
    height: 22px;
    min-width: 22px;
    padding: 0 5px;
    font-size: 0.8em;
  }
  /* phones: a tiny badge with the tasks still open (✓ when all are done) */
  .cal-m-count {
    justify-content: center;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.62em;
  }
  .cal-m-drop {
    right: 3px;
    bottom: 3px;
    padding: 1px 4px;
  }
}
</style>
