<script setup lang="ts">
/** Everything on one day (tasks, events, reminders, holidays) with day navigation and quick add. */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useActions } from '@/features/actions'
import { useTheme } from '@/stores/theme'
import { HOLIDAY_ICON } from '@/data/seed'
import { DOW_LONG, MON_LONG, TODAY, addDays, fmtDate, fmtTime, parseISO, relDate } from '@/lib/date'
import { tagColor, tagSoft } from '@/lib/util'
import type { Holiday } from '@/types'
import { itemsOn, openDayItem } from './tasks'

const props = defineProps<{ date?: string }>()
const theme = useTheme()
const act = useActions()

const ds = ref(props.date || TODAY)

const head = computed(() => {
  const dt = parseISO(ds.value)
  return { title: `${DOW_LONG[dt.getDay()]}, ${dt.getDate()} ${MON_LONG[dt.getMonth()]}`, sub: relDate(ds.value) === fmtDate(ds.value) ? String(dt.getFullYear()) : relDate(ds.value) }
})

const items = computed(() => {
  const d = theme.dark
  return itemsOn(ds.value).map((it) => {
    const c = tagColor(it.h, d)
    const tail: string[] = []
    if (it.k === 'task' && it.notes) tail.push('sticky_note_2')
    if (it.k === 'task' && it.rec) tail.push('repeat')
    const b = {
      it, key: it.k + it.id, title: it.title, c, tail, strike: it.done ? 'line-through' : 'none', op: it.done ? 0.5 : 1,
      dot: false, dotFill: 'transparent', icon: '', bg: 'transparent',
      when: it.allDay ? 'All day' : fmtTime(it.time),
      kind: { task: 'Task', event: 'Event', rem: it.rec ? 'Recurring reminder' : 'Reminder', trade: 'Trade', hol: 'Calendar' }[it.k],
    }
    if (it.k === 'task') return { ...b, bg: tagSoft(it.h, d), dot: true, dotFill: it.done ? c : 'transparent' }
    if (it.k === 'event') return { ...b, bg: `oklch(${d ? 0.76 : 0.6} .14 ${it.h} / ${d ? 0.36 : 0.26})` }
    if (it.k === 'rem') return { ...b, icon: it.rec ? 'repeat' : 'notifications' }
    if (it.k === 'trade') return { ...b, bg: tagSoft(it.h, d), icon: 'candlestick_chart' }
    return { ...b, bg: 'var(--fill)', icon: HOLIDAY_ICON[it.hk as Holiday['k']] || 'star', c: 'var(--text2)' }
  })
})
const count = computed(() => `${items.value.length} item${items.value.length === 1 ? '' : 's'}`)
</script>

<template>
  <GlassDialog name="agenda" label="Day agenda" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-1.5 pb-2.5 pl-[18px] pr-3 pt-3.5">
        <div class="flex flex-1 flex-col">
          <span class="text-[.8em] text-text2">{{ head.sub }} · {{ count }}</span>
          <span class="text-[1.15em] font-[680]">{{ head.title }}</span>
        </div>
        <button aria-label="Previous day" data-tip="Previous day" class="ag-nav" @click="ds = addDays(ds, -1)"><span class="ms text-[22px]">chevron_left</span></button>
        <button aria-label="Next day" data-tip="Next day" class="ag-nav" @click="ds = addDays(ds, 1)"><span class="ms text-[22px]">chevron_right</span></button>
        <button aria-label="Close" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>
    <ScrollArea content-class="flex flex-col gap-1 px-3 pb-3 [&>*]:flex-none">
      <div v-if="!items.length" class="p-9 text-center text-text3">Nothing on this day yet</div>
      <button
        v-for="x in items"
        :key="x.key"
        class="flex min-w-0 cursor-pointer items-center gap-3 rounded-r2 border-0 px-3 py-2.5 text-left hover:brightness-[.97]"
        :style="{ background: x.bg, opacity: x.op }"
        @click="openDayItem(x.it, ds)"
      >
        <span class="w-[58px] flex-none text-[.8em] tabular-nums text-text2">{{ x.when }}</span>
        <span v-if="x.dot" class="h-[9px] w-[9px] flex-none rounded-full" :style="{ border: `1.6px solid ${x.c}`, background: x.dotFill }" />
        <span v-if="x.icon" class="ms flex-none text-[17px]" :style="{ color: x.c }">{{ x.icon }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate font-[550]" :style="{ textDecoration: x.strike }">{{ x.title }}</span>
          <span class="text-[.74em] text-text3">{{ x.kind }}</span>
        </span>
        <span v-for="tl in x.tail" :key="tl" class="ms text-[15px] text-text3">{{ tl }}</span>
      </button>
    </ScrollArea>
    <div class="flex flex-none gap-2 border-t border-sep px-4 pb-4 pt-2.5">
      <button aria-label="New task on this day" data-tip="New task" class="ag-add" @click="act.newTask({ date: ds })">
        <span class="ms text-[19px]">add_task</span>Task
      </button>
      <button aria-label="New event on this day" class="ag-add" @click="act.newEvent({ date: ds })"><span class="ms text-[19px]">event</span>Event</button>
      <button aria-label="New reminder on this day" class="ag-add" @click="act.newReminder({ date: ds })">
        <span class="ms text-[19px]">notification_add</span>Reminder
      </button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.ag-nav {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.ag-nav:hover {
  background: var(--hover);
}
.ag-add {
  flex: 1;
  height: 40px;
  border-radius: 20px;
  border: 0;
  background: var(--fill);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  font-weight: 550;
  font-size: 0.86em;
}
</style>
