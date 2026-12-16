<script setup lang="ts">
/** Calendar toolbar: prev/next/today/pick a date, and the view switcher. */
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useActions } from '@/features/actions'
import { useCalendar, type CalView } from './store'
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'

const ui = useUi()
const cal = useCalendar()
const act = useActions()

const views = computed(() =>
  (
    [
      { k: 'day', i: 'view_day', l: 'Day' },
      { k: 'week', i: 'view_week', l: ui.mobile ? '3 days' : 'Week' },
      { k: 'month', i: 'calendar_view_month', l: 'Month' },
      { k: 'year', i: 'grid_view', l: 'Year' },
      { k: 'agenda', i: 'view_agenda', l: 'Agenda' },
    ] as { k: CalView; i: string; l: string }[]
  ).map((v) => ({ ...v, active: cal.view === v.k })),
)
function pickView(k: CalView) {
  cal.set({ view: k, anchor: k === 'month' ? cal.anchor : cal.sel || cal.anchor })
}
</script>

<template>
  <div class="flex gap-0.5">
    <button aria-label="Previous" data-tip="Previous" class="cal-tb" @click="cal.step(-1)">
      <span class="ms text-[22px]">chevron_left</span>
    </button>
    <button aria-label="Next" data-tip="Next" class="cal-tb" @click="cal.step(1)">
      <span class="ms text-[22px]">chevron_right</span>
    </button>
    <button aria-label="Go to today" data-tip="Today" class="cal-tb" @click="cal.today()">
      <span class="ms text-[20px]">today</span>
    </button>
    <button aria-label="Pick a date" data-tip="Pick a date" class="cal-tb" @click="act.openDatePicker('calendar')">
      <span class="ms text-[20px]">date_range</span>
    </button>
  </div>
  <span v-if="cal.full" class="ml-1 min-w-0 truncate text-[1.05em] font-[680]">{{ cal.title }}</span>
  <div class="flex-1" />
  <div role="group" aria-label="Calendar view" class="has-liquid relative flex gap-0.5 rounded-xl bg-fill p-0.5">
    <LiquidIndicator variant="accent" draggable />
    <button
      v-for="b in views"
      :key="b.k"
      :aria-label="b.l + ' view'"
      :data-tip="b.l"
      :data-active="b.active"
      :aria-pressed="b.active"
      class="grid h-[30px] w-[34px] cursor-pointer place-items-center rounded-[9px] border-0 bg-transparent transition-[color] duration-200"
      :class="b.active ? '' : 'hover:!bg-hover'"
      :style="{ color: b.active ? 'var(--accent)' : 'var(--text2)' }"
      @click="pickView(b.k)"
    >
      <span class="ms text-[19px]">{{ b.i }}</span>
    </button>
  </div>
  <button
    :aria-label="cal.full ? 'Exit full screen' : 'Full screen'"
    :data-tip="cal.full ? 'Exit full screen (Esc)' : 'Full screen'"
    :aria-pressed="cal.full"
    class="cal-tb ml-0.5"
    :style="cal.full ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined"
    @click="cal.setFull(!cal.full)"
  >
    <span class="ms text-[21px]">{{ cal.full ? 'close_fullscreen' : 'open_in_full' }}</span>
  </button>
</template>

<style scoped>
.cal-tb {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.cal-tb:hover {
  background: var(--hover);
}
</style>
