<script setup lang="ts">
/** Day / week (3 days on phones) time grid: day headers, all-day row, hourly grid with laid-out items and a now line. */
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { DOW, TODAY, fmtTime, fromMinutes, pad, parseISO, toMinutes } from '@/lib/date'
import { tagColor } from '@/lib/util'
import { chip, createMenu, dropTo, itemsOn, openAgenda, openItem, type CalItem } from './items'
import { useCalendar } from './store'
import CalChip from './CalChip.vue'
import CalScroll from './CalScroll.vue'

const ui = useUi()
const theme = useTheme()
const cal = useCalendar()
const mob = computed(() => ui.mobile)
const fs = computed(() => (mob.value ? '10px' : '11.5px'))
const gcols = computed(() => (mob.value ? '40px' : '56px') + ' repeat(' + cal.gridDays.length + ', minmax(0,1fr))')
const hours = computed(() => {
  const o = []
  for (let h = 1; h < 24; h++) o.push({ h, top: h * 48 + 'px', label: mob.value ? (h % 12 || 12) + (h < 12 ? 'a' : 'p') : fmtTime(pad(h) + ':00') })
  return o
})

type Timed = CalItem & { s: number; e: number; col: number; n: number }
/** Side-by-side layout for overlapping items. */
function lay(items: Timed[]) {
  items.sort((a, b) => a.s - b.s || b.e - a.e)
  const groups: Timed[][] = []
  let cur: Timed[] = []
  let end = -1
  items.forEach((it) => {
    if (it.s >= end && cur.length) {
      groups.push(cur)
      cur = []
    }
    cur.push(it)
    end = Math.max(end, it.e)
  })
  if (cur.length) groups.push(cur)
  groups.forEach((g) => {
    const cols: number[] = []
    g.forEach((it) => {
      let i = cols.findIndex((c) => c <= it.s)
      if (i < 0) {
        i = cols.length
        cols.push(0)
      }
      cols[i] = it.e
      it.col = i
    })
    g.forEach((it) => (it.n = cols.length))
  })
}

const cols = computed(() => {
  const d = theme.dark
  const nm = new Date(ui.now)
  const nowM = nm.getHours() * 60 + nm.getMinutes()
  return cal.gridDays.map((ds) => {
    const its = itemsOn(ds)
    const all = its.filter((i) => i.allDay)
    const timed: Timed[] = its
      .filter((i) => !i.allDay)
      .map((i) => ({ ...i, s: toMinutes(i.time), e: Math.min(1440, toMinutes(i.time) + Math.max(i.dur || 30, 20)), col: 0, n: 1 }))
    lay(timed)
    const dt = parseISO(ds)
    return {
      ds,
      dow: DOW[dt.getDay()],
      num: dt.getDate(),
      numBg: ds === TODAY ? 'var(--accent)' : 'transparent',
      numC: ds === TODAY ? 'var(--on-accent)' : 'var(--text)',
      allday: all.slice(0, 2).map((it) => ({ it, ch: chip(it, ds, mob.value) })),
      moreAll: all.length > 2 ? '+' + (all.length - 2) + ' more' : '',
      items: timed.map((i) => {
        const sh = i.e - i.s < 50
        return {
          it: i,
          key: i.k + i.id,
          title: i.title,
          range: i.k === 'rem' || i.k === 'trade' ? fmtTime(i.time) : fmtTime(i.time) + ' – ' + fmtTime(fromMinutes(i.e)),
          top: (i.s / 60) * 48 + 1 + 'px',
          h: Math.max(20, ((i.e - i.s) / 60) * 48 - 2) + 'px',
          left: `calc(${(i.col / i.n) * 100}% + 2px)`,
          width: `calc(${100 / i.n}% - 4px)`,
          bg: i.k === 'rem' ? 'var(--glass-strong)' : `oklch(${d ? 0.76 : 0.6} .14 ${i.h} / ${d ? 0.32 : 0.2})`,
          bd: `oklch(${d ? 0.76 : 0.6} .14 ${i.h} / .5)`,
          c: tagColor(i.h, d),
          strike: i.done ? 'line-through' : 'none',
          op: i.done ? 0.55 : 1,
          icon: i.k === 'rem' ? (i.rec ? 'repeat' : 'notifications') : i.k === 'task' ? (i.done ? 'check_circle' : 'radio_button_unchecked') : i.k === 'trade' ? 'candlestick_chart' : '',
          dir: sh ? 'row' : 'column',
          tail: [...(i.k === 'task' && i.notes ? ['sticky_note_2'] : []), ...(i.k === 'task' && i.rec ? ['repeat'] : [])],
          drag: i.k === 'task' || i.k === 'event',
        }
      }),
      now: ds === TODAY,
      nowTop: (nowM / 60) * 48 + 'px',
      bg: cal.dragOver === ds ? 'var(--accent-soft)' : 'transparent',
    }
  })
})

const yIn = (e: MouseEvent) => e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top
function create(e: MouseEvent, ds: string) {
  createMenu(e, ds, fromMinutes(Math.min(1425, Math.floor((yIn(e) / 48) * 4) * 15)))
}
function over(e: DragEvent, ds: string) {
  e.preventDefault()
  if (cal.dragOver !== ds) cal.dragOver = ds
}
function drop(e: DragEvent, ds: string) {
  e.preventDefault()
  dropTo(ds, fromMinutes(Math.max(0, Math.min(1425, Math.round((yIn(e) / 48) * 4) * 15))))
}
function dropAll(e: DragEvent, ds: string) {
  e.preventDefault()
  dropTo(ds, null)
}
function dragStart(e: DragEvent, i: CalItem) {
  cal.startDrag(i.k, i.id)
  e.dataTransfer?.setData('text/plain', i.k)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="grid flex-none border-b border-sep" :style="{ gridTemplateColumns: gcols }">
      <div />
      <button
        v-for="col in cols"
        :key="col.ds"
        class="flex cursor-pointer flex-col items-center gap-[3px] border-0 bg-transparent pb-1.5 pt-2"
        @click="openAgenda(col.ds)"
      >
        <span class="text-[.72em] font-semibold text-text3">{{ col.dow }}</span>
        <span
          class="grid h-[30px] min-w-[30px] place-items-center rounded-[15px] font-[650] tabular-nums"
          :style="{ background: col.numBg, color: col.numC }"
          >{{ col.num }}</span
        >
      </button>
    </div>
    <div class="grid min-h-[30px] flex-none border-b border-sep" :style="{ gridTemplateColumns: gcols }">
      <div class="pr-1.5 pt-[7px] text-right text-[.66em] text-text3">all-day</div>
      <div
        v-for="col in cols"
        :key="col.ds"
        class="flex min-w-0 flex-col gap-0.5 border-l border-sep p-[3px]"
        @dragover.prevent
        @drop="dropAll($event, col.ds)"
      >
        <CalChip v-for="x in col.allday" :key="x.ch.key" :chip="x.ch" :item="x.it" :ds="col.ds" />
        <button
          v-if="col.moreAll"
          class="cursor-pointer border-0 bg-transparent px-1 py-0 text-left font-[650] text-text2"
          :style="{ fontSize: fs }"
          @click="openAgenda(col.ds)"
        >
          {{ col.moreAll }}
        </button>
      </div>
    </div>
    <div class="relative min-h-0 flex-1">
      <CalScroll up-label="Earlier hours" down-label="Later hours" :pos="cal.gridPos" :arrow-z="4" @scrolled="cal.gridPos = $event">
        <div class="relative grid h-[1152px]" :style="{ gridTemplateColumns: gcols }">
          <div class="relative">
            <span
              v-for="h in hours"
              :key="h.h"
              class="absolute right-1.5 -translate-y-1/2 whitespace-nowrap text-[.66em] text-text3"
              :style="{ top: h.top }"
              >{{ h.label }}</span
            >
          </div>
          <div
            v-for="col in cols"
            :key="col.ds"
            class="relative cursor-cell border-l border-sep"
            :style="{
              backgroundImage: 'linear-gradient(var(--sep) 1px, transparent 1px)',
              backgroundSize: '100% 48px',
              backgroundColor: col.bg,
            }"
            @click="create($event, col.ds)"
            @dragover="over($event, col.ds)"
            @drop="drop($event, col.ds)"
          >
            <button
              v-for="ev in col.items"
              :key="ev.key"
              :draggable="ev.drag"
              class="grid-ev absolute z-[1] flex cursor-pointer items-start gap-x-[5px] gap-y-px overflow-hidden rounded-[7px] px-1.5 py-[3px] text-left text-[11.5px] leading-[1.3] text-text"
              :style="{
                top: ev.top,
                height: ev.h,
                left: ev.left,
                width: ev.width,
                flexDirection: ev.dir as 'row' | 'column',
                border: `1px solid ${ev.bd}`,
                background: ev.bg,
                opacity: ev.op,
              }"
              @dragstart="dragStart($event, ev.it)"
              @click.stop="openItem(ev.it, col.ds)"
            >
              <span class="flex min-w-0 max-w-full items-center gap-[3px]">
                <span v-if="ev.icon" class="ms text-[12px]" :style="{ color: ev.c }">{{ ev.icon }}</span>
                <span class="truncate font-semibold" :style="{ textDecoration: ev.strike }">{{ ev.title }}</span>
                <span v-for="tl in ev.tail" :key="tl" class="ms text-[11px] text-text3">{{ tl }}</span>
              </span>
              <span class="whitespace-nowrap text-[10.5px] text-text2">{{ ev.range }}</span>
            </button>
            <div v-if="col.now" class="pointer-events-none absolute -left-px right-0 z-[3] h-0.5 bg-bad" :style="{ top: col.nowTop }">
              <span class="absolute -left-[5px] -top-1 h-2.5 w-2.5 rounded-full bg-bad" />
            </div>
          </div>
        </div>
      </CalScroll>
    </div>
  </div>
</template>

<style scoped>
.grid-ev {
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.grid-ev:hover {
  z-index: 2;
  box-shadow: var(--elev);
}
</style>
