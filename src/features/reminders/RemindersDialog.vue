<script setup lang="ts">
/** Reminders: Today / Upcoming / Recurring / Overdue / Completed / Paused lists with quick actions. */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useActions } from '@/features/actions'
import { TODAY, fmtTime, relDate } from '@/lib/date'
import { endLabel, occurrenceDone, occurrenceTime, recurrenceLabel } from './recurrence'
import { askDeleteReminder, completeReminder, linkInfo, openSnoozeMenu, togglePauseReminder, uncompleteReminder } from './actions'
import { useReminders, type RemEntry, type RemFilter } from './store'

const store = useReminders()
const act = useActions()

const F: [RemFilter, string][] = [
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['recurring', 'Recurring'],
  ['overdue', 'Overdue'],
  ['completed', 'Completed'],
  ['paused', 'Paused'],
]
const EMPTY: Record<RemFilter, string> = {
  today: 'No reminders today',
  upcoming: 'Nothing coming up in the next 45 days',
  recurring: 'No recurring reminders',
  overdue: 'Nothing overdue',
  completed: 'No completed reminders yet',
  paused: 'No paused reminders',
}
const filters = computed(() =>
  F.map(([k, l]) => {
    const n = store.lists[k].length
    return { k, l: l + (n ? ' ' + n : ''), active: store.filter === k }
  }),
)
const body = ref<HTMLElement | null>(null)
function pick(k: RemFilter) {
  store.filter = k
  const el = body.value?.closest('[role=dialog]')?.querySelector<HTMLElement>('.overflow-y-auto')
  if (el) el.scrollTop = 0
}

const PRIO = { high: 'var(--bad)', medium: 'var(--warn)', low: 'var(--text3)' } as const

function row(x: RemEntry) {
  const { r, ds, mode } = x
  const rec = r.rec.freq !== 'none'
  const time = ds ? occurrenceTime(r, ds) : r.time
  const done = mode === 'done' || (ds ? occurrenceDone(r, ds) : r.done)
  const pr = PRIO[r.priority]
  const lk = linkInfo(r.link)
  const hr = r.rec.freq === 'hourly'
  const every = 'every ' + (r.rec.interval > 1 ? r.rec.interval + 'h' : 'hour')
  const when =
    mode === 'series'
      ? recurrenceLabel(r) + (hr ? ' from ' : ' · ') + fmtTime(r.time) + endLabel(r) + (r.paused ? ' · paused' : '')
      : relDate(ds!) + ', ' + (hr ? every + ' from ' + fmtTime(time) : fmtTime(time)) + (rec ? ' · ' + recurrenceLabel(r) : '')
  return {
    key: r.id + (ds || '') + mode,
    id: r.id,
    ds,
    mode,
    title: (ds && r.over[ds]?.title) || r.title,
    when,
    rec,
    done,
    prio: pr,
    lk,
    strike: done ? 'line-through' : 'none',
    op: r.paused && mode !== 'series' ? 0.55 : 1,
    ring: done ? 'var(--accent)' : pr,
    fill: done ? 'var(--accent)' : 'transparent',
    wc: mode === 'overdue' ? 'var(--bad)' : 'var(--text2)',
    canDone: mode !== 'series',
    canSnooze: !done && mode !== 'series' && !r.paused,
    chk: done ? 'Mark not done' : rec ? 'Complete this occurrence' : 'Complete',
    pauseI: r.paused ? 'play_circle' : 'pause_circle',
    pauseL: r.paused ? 'Resume' : 'Pause',
  }
}
const rows = computed(() => store.lists[store.filter].map(row))
type Row = ReturnType<typeof row>

function complete(x: Row) {
  if (x.done) uncompleteReminder(x.id, x.ds)
  else completeReminder(x.id, x.ds || TODAY)
}
const edit = (x: Row) => act.openReminder(x.id, x.mode === 'series' ? null : x.ds)
</script>

<template>
  <GlassDialog name="rem" label="Reminders" tall max-width="660px" body-class="px-2.5 pb-4">
    <template #header="{ close }">
      <div ref="body" class="flex flex-none items-center gap-2 pb-2 pl-[18px] pr-3 pt-3.5">
        <span class="ms text-[22px] text-accent">notifications</span>
        <span class="flex-1 text-[1.1em] font-[680]">Reminders</span>
        <button aria-label="New reminder" data-tip="New reminder" class="rem-hb bg-accent text-on-accent" @click="act.newReminder({})">
          <span class="ms text-[20px]">notification_add</span>
        </button>
        <button aria-label="Close" class="rem-hb bg-fill text-text2" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
      <div class="mx-4 mb-2.5 mt-0.5 flex flex-none overflow-x-auto rounded-[10px] bg-fill p-0.5 [scrollbar-width:none]">
        <button
          v-for="o in filters"
          :key="o.k"
          class="h-8 flex-[1_0_auto] cursor-pointer whitespace-nowrap rounded-lg border-0 px-3 text-[.8em] font-semibold"
          :style="{
            background: o.active ? 'var(--glass-strong)' : 'transparent',
            boxShadow: o.active ? 'var(--sh-sm), var(--hl)' : 'none',
            color: o.active ? 'var(--text)' : 'var(--text2)',
          }"
          @click="pick(o.k)"
        >
          {{ o.l }}
        </button>
      </div>
    </template>

    <div v-if="!rows.length" class="px-5 py-[50px] text-center text-text3">
      <span class="ms text-[40px]">notifications_off</span>
      <div class="mt-2">{{ EMPTY[store.filter] }}</div>
    </div>
    <div
      v-for="x in rows"
      :key="x.key"
      role="button"
      tabindex="0"
      class="flex cursor-pointer items-start gap-3 rounded-r2 py-[11px] pl-2.5 pr-2 hover:bg-hover"
      :style="{ opacity: x.op }"
      @click="edit(x)"
      @keydown.enter.self="edit(x)"
    >
      <button
        v-if="x.canDone"
        :aria-label="x.chk"
        :data-tip="x.chk"
        class="mt-px grid h-[22px] w-[22px] flex-none cursor-pointer place-items-center rounded-full p-0"
        :style="{ border: `1.6px solid ${x.ring}`, background: x.fill }"
        @click.stop="complete(x)"
      >
        <span v-if="x.done" class="ms text-[14px] text-on-accent" style="font-weight: 700; animation: pop 0.3s">check</span>
      </button>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <div class="flex min-w-0 items-center gap-1.5">
          <span class="h-1.5 w-1.5 flex-none rounded-full" :style="{ background: x.prio }" />
          <span class="truncate font-[560]" :style="{ textDecoration: x.strike }">{{ x.title }}</span>
          <span v-if="x.rec" aria-label="Recurring" class="ms text-[15px] text-text3">repeat</span>
        </div>
        <span class="text-[.8em]" :style="{ color: x.wc }">{{ x.when }}</span>
        <button
          v-if="x.lk"
          class="mt-[3px] inline-flex h-[22px] max-w-full cursor-pointer items-center gap-1 self-start rounded-[11px] border-0 bg-fill px-2 text-[.74em]"
          @click.stop="x.lk.open()"
        >
          <span class="ms text-[13px]">{{ x.lk.icon }}</span>
          <span class="truncate">{{ x.lk.label }}</span>
        </button>
      </div>
      <div class="flex flex-none">
        <button v-if="x.canSnooze" aria-label="Snooze" data-tip="Snooze" class="rem-act" @click.stop="openSnoozeMenu($event, x.id, x.ds || TODAY)">
          <span class="ms text-[19px]">snooze</span>
        </button>
        <button :aria-label="x.pauseL" :data-tip="x.pauseL" class="rem-act" @click.stop="togglePauseReminder(x.id)">
          <span class="ms text-[19px]">{{ x.pauseI }}</span>
        </button>
        <button
          aria-label="Delete"
          data-tip="Delete"
          class="rem-act hover:!text-bad"
          @click.stop="askDeleteReminder(x.id, x.mode === 'series' ? null : x.ds)"
        >
          <span class="ms text-[19px]">delete</span>
        </button>
      </div>
    </div>
  </GlassDialog>
</template>

<style scoped>
.rem-hb {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.rem-act {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.rem-act:hover {
  background: var(--hover);
}
</style>
