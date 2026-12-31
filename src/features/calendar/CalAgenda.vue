<script setup lang="ts">
/** Agenda view: the next four weeks from the anchor, days with items only. */
import { computed } from 'vue'
import { TODAY, addDays, fmtDate, fmtTime, relDate } from '@/lib/date'
import { chip, itemsOn, openItem } from './items'
import { useCalendar } from './store'
import CalScroll from './CalScroll.vue'

const cal = useCalendar()
const KIND = { task: 'Task', event: 'Event', rem: 'Reminder', trade: 'Trade', hol: 'Calendar' } as const

const days = computed(() => {
  const out = []
  for (let i = 0; i < 28; i++) {
    const ds = addDays(cal.anchor, i)
    const its = itemsOn(ds)
    if (!its.length) continue
    out.push({
      ds,
      label: relDate(ds),
      sub: ds === TODAY || ds === addDays(TODAY, 1) || ds === addDays(TODAY, -1) ? fmtDate(ds) : '',
      hl: ds === TODAY ? 'var(--accent)' : 'var(--text)',
      items: its.map((it) => ({ it, ch: chip(it, ds, false), when: it.allDay ? 'All day' : fmtTime(it.time), kind: KIND[it.k] })),
    })
  }
  return out
})
</script>

<template>
  <CalScroll content-class="px-2.5 pb-[30px] pt-2">
    <div v-if="!days.length" class="px-5 py-[60px] text-center text-text3">Nothing in the next four weeks</div>
    <div v-for="dy in days" :key="dy.ds" class="grid grid-cols-[110px_1fr] gap-3 border-b border-sep px-1.5 py-3">
      <div class="flex flex-col">
        <span class="font-[650]" :style="{ color: dy.hl }">{{ dy.label }}</span>
        <span class="text-[.78em] text-text3">{{ dy.sub }}</span>
      </div>
      <div class="flex min-w-0 flex-col gap-1">
        <button
          v-for="x in dy.items"
          :key="x.ch.key"
          class="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[9px] border-0 px-2 py-1.5 text-left"
          :style="{ background: x.ch.bg, opacity: x.ch.op }"
          @click="openItem(x.it, dy.ds)"
        >
          <span class="w-[62px] flex-none text-[.8em] tabular-nums text-text2">{{ x.when }}</span>
          <span
            v-if="x.ch.dot"
            class="h-2 w-2 flex-none rounded-full"
            :style="{ border: `1.5px solid ${x.ch.c}`, background: x.ch.dotFill }"
          />
          <span v-if="x.ch.icon" class="ms text-[15px]" :style="{ color: x.ch.c }">{{ x.ch.icon }}</span>
          <span class="min-w-0 flex-1 truncate text-[.92em]" :style="{ textDecoration: x.ch.strike }">{{ x.ch.title }}</span>
          <span v-for="tl in x.ch.tail" :key="tl" class="ms text-[14px] text-text3">{{ tl }}</span>
          <span class="text-[.72em] text-text3">{{ x.kind }}</span>
        </button>
      </div>
    </div>
  </CalScroll>
</template>
