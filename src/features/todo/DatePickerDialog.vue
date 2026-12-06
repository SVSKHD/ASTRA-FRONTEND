<script setup lang="ts">
/** Month date picker for the todo strip ('todo') or the calendar ('calendar'). */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { DOW, MON_LONG, TODAY, parseISO, toISO } from '@/lib/date'
import { useCalendar } from '@/features/calendar/store'

const props = defineProps<{
  kind?: 'todo' | 'calendar'
  /** pick a date for something else (e.g. moving selected tasks) instead of navigating */
  onPick?: (ds: string) => void
  title?: string
}>()
const ui = useUi()
const settings = useSettings()
const cal = useCalendar()
const isCal = computed(() => props.kind === 'calendar')
/** highlighted day: the calendar's selection or the todo day */
const cur = computed(() => (isCal.value ? cal.sel : ui.selDate))

const a = parseISO(isCal.value ? cal.anchor : ui.selDate)
const y = ref(a.getFullYear())
const m = ref(a.getMonth())

const wd = computed(() => [0, 1, 2, 3, 4, 5, 6].map((i) => DOW[(i + settings.s.weekStart) % 7].slice(0, 2)))
const days = computed(() => {
  const first = new Date(y.value, m.value, 1)
  const off = (first.getDay() - settings.s.weekStart + 7) % 7
  const n = new Date(y.value, m.value + 1, 0).getDate()
  const out: { key: string; ds: string | null; num: number | ''; bg: string; c: string }[] = []
  for (let i = 0; i < off; i++) out.push({ key: 'b' + i, ds: null, num: '', bg: 'transparent', c: 'transparent' })
  for (let k = 1; k <= n; k++) {
    const ds = toISO(new Date(y.value, m.value, k))
    out.push({
      key: ds, ds, num: k,
      bg: ds === TODAY ? 'var(--accent)' : ds === cur.value ? 'var(--accent-soft)' : 'transparent',
      c: ds === TODAY ? 'var(--on-accent)' : 'var(--text)',
    })
  }
  return out
})
function mv(d: number) {
  const x = new Date(y.value, m.value + d, 1)
  y.value = x.getFullYear()
  m.value = x.getMonth()
}
function pick(ds: string) {
  if (props.onPick) {
    ui.close('dp')
    return props.onPick(ds)
  }
  if (isCal.value) cal.goTo(ds)
  else ui.setDate(ds)
  ui.close('dp')
}
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
</script>

<template>
  <div
    class="absolute inset-0 flex items-center justify-center bg-scrim p-5"
    :style="{ zIndex: ui.zOf('dp'), animation: 'fadeIn .2s' }"
    @click="onBackdrop"
  >
    <div
      role="dialog"
      aria-modal="true"
      :aria-label="title || 'Pick a date'"
      class="glass-strong flex w-[min(340px,100%)] flex-col gap-2.5 rounded-r1 p-4"
      style="animation: dlgIn 0.26s cubic-bezier(0.2, 0.9, 0.25, 1.2)"
    >
      <div v-if="title" class="text-center text-[.84em] font-[600] text-text2">{{ title }}</div>
      <div class="flex items-center gap-0.5">
        <button aria-label="Previous year" class="dp-nav" @click="mv(-12)"><span class="ms text-[20px]">keyboard_double_arrow_left</span></button>
        <button aria-label="Previous month" class="dp-nav" @click="mv(-1)"><span class="ms text-[20px]">chevron_left</span></button>
        <span class="flex-1 text-center font-[650]">{{ MON_LONG[m] }} {{ y }}</span>
        <button aria-label="Next month" class="dp-nav" @click="mv(1)"><span class="ms text-[20px]">chevron_right</span></button>
        <button aria-label="Next year" class="dp-nav" @click="mv(12)"><span class="ms text-[20px]">keyboard_double_arrow_right</span></button>
      </div>
      <div class="grid grid-cols-7 gap-0.5">
        <span v-for="w in wd" :key="w" class="py-1 text-center text-[.72em] text-text3">{{ w }}</span>
        <button
          v-for="d in days"
          :key="d.key"
          :disabled="!d.ds"
          class="aspect-square cursor-pointer rounded-full border-0 text-[.86em] tabular-nums hover:outline hover:outline-1 hover:outline-accent disabled:cursor-default disabled:outline-none"
          :style="{ background: d.bg, color: d.c }"
          @click="d.ds && pick(d.ds)"
        >
          {{ d.num }}
        </button>
      </div>
      <div class="flex justify-between">
        <button class="h-[34px] cursor-pointer rounded-[17px] border-0 bg-fill px-3.5 font-[550]" @click="pick(TODAY)">Today</button>
        <button class="h-[34px] cursor-pointer rounded-[17px] border-0 bg-transparent px-3.5 text-text2" @click="ui.close('dp')">Close</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dp-nav {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
</style>
