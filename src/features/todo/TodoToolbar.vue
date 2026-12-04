<script setup lang="ts">
/** Week strip above the todo list: month (pick a date), previous/next week, the 7 days with open counts, today. */
import { computed } from 'vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { DOW, MON, TODAY, addDays, fmtDate, parseISO } from '@/lib/date'

const ui = useUi()
const theme = useTheme()
const settings = useSettings()
const ws = useWorkspace()
const act = useActions()

const days = computed(() => {
  const sd = ui.selDate
  const wsd = settings.s.weekStart
  const start = addDays(sd, -((parseISO(sd).getDay() - wsd + 7) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const ds = addDays(start, i)
    const dt = parseISO(ds)
    const n = ws.tasks.filter((t) => t.scheduled === ds)
    const open = n.filter((t) => !t.done).length
    const sel = ds === sd
    const td = ds === TODAY
    return {
      ds,
      dow: ui.mobile ? DOW[dt.getDay()].slice(0, 2) : DOW[dt.getDay()],
      num: dt.getDate(),
      cnt: n.length ? (open ? String(open) : '✓') : '',
      cntC: sel ? 'var(--on-accent)' : open ? 'var(--accent)' : 'var(--text3)',
      bg: sel ? 'var(--accent)' : 'transparent',
      c: sel ? 'var(--on-accent)' : td ? 'var(--accent)' : 'var(--text)',
      dc: sel ? 'var(--on-accent)' : 'var(--text3)',
      ring: td && !sel ? 'inset 0 0 0 1.5px var(--accent)' : 'none',
      fw: sel || td ? 700 : 500,
      aria: fmtDate(ds) + (n.length ? `, ${open} open of ${n.length}` : ', nothing scheduled'),
    }
  })
})
const month = computed(() => {
  const d = parseISO(ui.selDate)
  return MON[d.getMonth()] + ' ' + d.getFullYear()
})
const anim = computed(() => (theme.motion ? `hdrIn ${(0.3 * theme.motion).toFixed(2)}s ease-out both` : 'none'))

const step = (n: number) => ui.setDate(addDays(ui.selDate, n))
const pick = () => act.openDatePicker('todo')

let tx = 0
const ts = (e: TouchEvent) => (tx = e.touches[0].clientX)
function te(e: TouchEvent) {
  const dx = e.changedTouches[0].clientX - tx
  if (Math.abs(dx) > 50) step(dx < 0 ? 7 : -7)
}
</script>

<template>
  <div :key="ui.selDate" class="flex min-w-0 flex-1 items-center gap-1" :style="{ animation: anim }" @touchstart.passive="ts" @touchend="te">
    <button
      v-if="!ui.mobile"
      data-tip="Pick a date"
      aria-label="Pick a date"
      class="min-w-[82px] flex-none cursor-pointer border-0 bg-transparent px-1.5 text-left text-[.92em] font-[650]"
      @click="pick"
    >
      {{ month }}
    </button>
    <button aria-label="Previous week" data-tip="Previous week" class="strip-btn" @click="step(-7)">
      <span class="ms text-[22px]">chevron_left</span>
    </button>
    <div role="tablist" aria-label="Week" class="grid min-w-0 flex-1 grid-cols-[repeat(7,minmax(0,1fr))] gap-1">
      <button
        v-for="d in days"
        :key="d.ds"
        role="tab"
        :aria-selected="d.ds === ui.selDate"
        :aria-label="d.aria"
        class="flex h-[54px] min-w-0 cursor-pointer flex-col items-center justify-center gap-px rounded-[14px] border-0 transition-[background] duration-theme hover:brightness-[.97]"
        :style="{ background: d.bg, boxShadow: d.ring, color: d.c }"
        @click="ui.setDate(d.ds)"
      >
        <span class="text-[.66em] font-semibold" :style="{ color: d.dc }">{{ d.dow }}</span>
        <span class="text-[1.05em] leading-[1.15] tabular-nums" :style="{ fontWeight: d.fw }">{{ d.num }}</span>
        <span class="min-h-[11px] text-[.62em] font-bold" :style="{ color: d.cntC }">{{ d.cnt }}</span>
      </button>
    </div>
    <button aria-label="Next week" data-tip="Next week" class="strip-btn" @click="step(7)">
      <span class="ms text-[22px]">chevron_right</span>
    </button>
    <button v-if="ui.selDate !== TODAY" aria-label="Go to today" data-tip="Go to today" class="strip-btn" @click="ui.setDate(TODAY)">
      <span class="ms text-[22px]">today</span>
    </button>
    <button v-if="ui.mobile" aria-label="Pick a date" data-tip="Pick a date" class="strip-btn" @click="pick">
      <span class="ms text-[22px]">calendar_month</span>
    </button>
  </div>
</template>

<style scoped>
.strip-btn {
  width: 30px;
  height: 44px;
  flex: none;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.strip-btn:hover {
  background: var(--hover);
}
</style>
