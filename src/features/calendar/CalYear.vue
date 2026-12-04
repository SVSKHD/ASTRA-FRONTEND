<script setup lang="ts">
/** Year view: twelve mini months shaded by how busy each day is. */
import { computed } from 'vue'
import { MON_LONG, TODAY, fmtDate, parseISO, toISO } from '@/lib/date'
import { itemsOn } from './items'
import { useCalendar } from './store'
import CalScroll from './CalScroll.vue'

const cal = useCalendar()

const months = computed(() => {
  const y = parseISO(cal.anchor).getFullYear()
  const ws = cal.weekStart
  return MON_LONG.map((name, mi) => {
    const first = new Date(y, mi, 1)
    const off = (first.getDay() - ws + 7) % 7
    const n = new Date(y, mi + 1, 0).getDate()
    const days: { key: string; ds: string | null; num: number | ''; bg: string; c: string; aria?: string }[] = []
    for (let i = 0; i < off; i++) days.push({ key: 'b' + i, ds: null, num: '', bg: 'transparent', c: 'transparent' })
    for (let k = 1; k <= n; k++) {
      const ds = toISO(new Date(y, mi, k))
      const cnt = itemsOn(ds).filter((i) => i.k !== 'hol' && !(i.k === 'rem' && i.allDay)).length
      days.push({
        key: ds,
        ds,
        num: k,
        bg: ds === TODAY ? 'var(--accent)' : cnt ? `color-mix(in oklch, var(--accent) ${Math.min(10 + cnt * 9, 62)}%, transparent)` : 'transparent',
        c: ds === TODAY ? 'var(--on-accent)' : 'var(--text)',
        aria: fmtDate(ds) + ', ' + cnt + ' items',
      })
    }
    return { name, days, first: toISO(first) }
  })
})
</script>

<template>
  <CalScroll content-class="grid content-start gap-x-6 gap-y-5 p-4 [grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]">
    <div v-for="mo in months" :key="mo.name" class="flex flex-col gap-1.5">
      <button
        class="cursor-pointer border-0 bg-transparent p-0 text-left font-[650] text-accent"
        @click="cal.set({ view: 'month', anchor: mo.first })"
      >
        {{ mo.name }}
      </button>
      <div class="grid grid-cols-7 gap-0.5">
        <template v-for="dd in mo.days" :key="dd.key">
          <button
            v-if="dd.ds"
            :aria-label="dd.aria"
            class="aspect-square cursor-pointer rounded-md border-0 p-0 text-[.7em] tabular-nums hover:outline hover:outline-1 hover:outline-accent"
            :style="{ background: dd.bg, color: dd.c }"
            @click="cal.set({ view: 'day', anchor: dd.ds, sel: dd.ds })"
          >
            {{ dd.num }}
          </button>
          <span v-else />
        </template>
      </div>
    </div>
  </CalScroll>
</template>
