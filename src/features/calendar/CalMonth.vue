<script setup lang="ts">
/** Month view: 6×7 day cells with as many item chips as fit, drag targets and a create menu. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { DOW, TODAY, addDays, fmtDate, parseISO, toISO } from '@/lib/date'
import { chip, createMenu, dropTo, itemsOn, openAgenda } from './items'
import { useCalendar } from './store'
import CalChip from './CalChip.vue'

const ui = useUi()
const cal = useCalendar()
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
const wd = computed(() => [0, 1, 2, 3, 4, 5, 6].map((i) => DOW[(i + cal.weekStart) % 7]).map((w) => (mob.value ? w[0] : w)))
const fs = computed(() => (mob.value ? '10px' : '11.5px'))

const cells = computed(() => {
  const ad = parseISO(cal.anchor)
  const first = new Date(ad.getFullYear(), ad.getMonth(), 1)
  const start = addDays(toISO(first), -((first.getDay() - cal.weekStart + 7) % 7))
  const cellH = (ch.value - 30) / 6
  const max = Math.max(0, Math.floor((cellH - 27) / (mob.value ? 15 : 19)))
  const out = []
  for (let i = 0; i < 42; i++) {
    const ds = addDays(start, i)
    const dt = parseISO(ds)
    const its = itemsOn(ds)
    const show = its.slice(0, max)
    const more = its.length - show.length
    const isT = ds === TODAY
    const isSel = ds === cal.sel
    out.push({
      ds,
      num: dt.getDate(),
      aria: fmtDate(ds) + ', ' + its.length + ' items',
      br: i % 7 < 6 ? '1px solid var(--sep)' : '0',
      bb: i < 35 ? '1px solid var(--sep)' : '0',
      bg: cal.dragOver === ds ? 'var(--accent-soft)' : isSel ? 'var(--hover)' : 'transparent',
      op: dt.getMonth() === ad.getMonth() ? 1 : 0.45,
      numBg: isT ? 'var(--accent)' : 'transparent',
      numC: isT ? 'var(--on-accent)' : 'var(--text)',
      numW: isT || isSel ? 700 : 500,
      ring: isSel && !isT ? 'inset 0 0 0 1.5px var(--accent)' : 'none',
      items: show.map((it) => ({ it, ch: chip(it, ds, mob.value) })),
      more: more ? (mob.value ? '+' + more : show.length ? more + ' more' : more + (more > 1 ? ' items' : ' item')) : '',
    })
  }
  return out
})

function over(e: DragEvent, ds: string) {
  e.preventDefault()
  if (cal.dragOver !== ds) cal.dragOver = ds
}
function drop(e: DragEvent, ds: string) {
  e.preventDefault()
  dropTo(ds, undefined)
}
</script>

<template>
  <div ref="root" class="grid h-full grid-cols-[repeat(7,minmax(0,1fr))] grid-rows-[30px_repeat(6,minmax(0,1fr))]">
    <div v-for="(w, i) in wd" :key="i" class="flex items-center justify-center border-b border-sep text-[.74em] font-semibold text-text3">
      {{ w }}
    </div>
    <div
      v-for="c in cells"
      :key="c.ds"
      class="flex min-h-0 min-w-0 cursor-cell flex-col gap-0.5 overflow-hidden p-[3px] transition-[background] duration-150"
      :style="{ borderRight: c.br, borderBottom: c.bb, background: c.bg }"
      @click="createMenu($event, c.ds, null)"
      @dragover="over($event, c.ds)"
      @drop="drop($event, c.ds)"
    >
      <div class="flex flex-none items-center justify-between gap-0.5">
        <button
          :aria-label="c.aria"
          class="h-[22px] min-w-[22px] cursor-pointer rounded-[11px] border-0 px-[5px] text-[.78em] tabular-nums hover:brightness-95"
          :style="{ background: c.numBg, color: c.numC, boxShadow: c.ring, fontWeight: c.numW, opacity: c.op }"
          @click.stop="openAgenda(c.ds)"
        >
          {{ c.num }}
        </button>
        <button
          v-if="c.more"
          aria-label="Show all items"
          class="min-w-0 cursor-pointer overflow-hidden whitespace-nowrap rounded-lg border-0 bg-fill px-1.5 py-px font-[650] text-text2 hover:text-accent"
          :style="{ fontSize: fs }"
          @click.stop="openAgenda(c.ds)"
        >
          {{ c.more }}
        </button>
      </div>
      <CalChip v-for="x in c.items" :key="x.ch.key" :chip="x.ch" :item="x.it" :ds="c.ds" full />
    </div>
  </div>
</template>
