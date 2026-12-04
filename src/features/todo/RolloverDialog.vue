<script setup lang="ts">
/**
 * Carry-over: unfinished tasks from earlier days. Choose per task (today, tomorrow,
 * the selected day, a picked date or keep), optionally let Bubbles suggest, then
 * review and confirm. Only the scheduled date changes; every move is logged.
 */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useActions } from '@/features/actions'
import { recurrenceLabel } from '@/features/reminders/recurrence'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, addDays, fmtDate, fmtTime } from '@/lib/date'
import { applyRoll, pendingTasks, suggestRoll, suggestionLabel, type RollAction, type RollChoice } from './rollover'

const ui = useUi()
const ws = useWorkspace()
const act = useActions()

const R = reactive<Record<string, RollChoice>>({})
pendingTasks(ws.tasks).forEach((t) => (R[t.id] = { on: true, act: 'today', date: addDays(TODAY, 2) }))
const sug = reactive<Record<string, string>>({})
const confirming = ref(false)

const sd = computed(() => ui.selDate)
const hasSel = computed(() => sd.value !== TODAY && sd.value !== addDays(TODAY, 1))
const opts = computed<{ k: RollAction; l: string }[]>(() => [
  { k: 'today', l: 'Today' },
  { k: 'tomorrow', l: 'Tomorrow' },
  ...(hasSel.value ? [{ k: 'sel' as const, l: fmtDate(sd.value) }] : []),
  { k: 'date', l: 'Pick date' },
  { k: 'keep', l: 'Keep' },
])
function setR(id: string, p: Partial<RollChoice>) {
  R[id] = { ...R[id], ...p }
  confirming.value = false
}

const rows = computed(() =>
  ws.tasks
    .filter((t) => R[t.id] && !t.done)
    .map((t) => {
      const o = R[t.id]
      const rem = t.remId ? ws.reminder(t.remId) : undefined
      return {
        id: t.id,
        o,
        title: t.title,
        from: 'Originally ' + fmtDate(t.scheduled) + ' · started ' + fmtDate(t.start.slice(0, 10)),
        tags: t.tags.map((g) => ({ name: g, c: ws.tagCol(g) })),
        notesN: t.noteIds.length ? String(t.noteIds.length) : '',
        rolls: t.rollovers.length ? `Carried over ${t.rollovers.length}× before` : 'Not carried over before',
        rollsC: t.rollovers.length ? 'var(--warn)' : 'var(--text3)',
        sug: sug[t.id] || '',
        rem: rem
          ? 'Reminder ' + (rem.rec.freq !== 'none' ? recurrenceLabel(rem) : fmtDate(rem.date) + ', ' + fmtTime(rem.time)) + ' stays as is. Review it after moving.'
          : '',
        remId: rem?.id,
      }
    }),
)

const cnt = computed(() => {
  const c: Record<RollAction, number> = { today: 0, tomorrow: 0, sel: 0, date: 0, keep: 0 }
  rows.value.forEach((r) => r.o.on && c[r.o.act]++)
  return c
})
const sel = computed(() => Object.values(cnt.value).reduce((a, x) => a + x, 0))
const all = computed(() => rows.value.length > 0 && sel.value === rows.value.length)
const counts = computed(() =>
  (
    [
      ['today', 'Today'],
      ['tomorrow', 'Tomorrow'],
      ...(hasSel.value ? [['sel', fmtDate(sd.value)]] : []),
      ['date', 'Custom date'],
      ['keep', 'Keep'],
    ] as [RollAction, string][]
  ).map(([k, l]) => ({ k, l, n: String(cnt.value[k] || 0) })),
)
const bulk = computed(() => [
  { k: 'today' as const, l: 'All to Today' },
  { k: 'tomorrow' as const, l: 'All to Tomorrow' },
  ...(hasSel.value ? [{ k: 'sel' as const, l: 'All to ' + fmtDate(sd.value) }] : []),
  { k: 'keep' as const, l: 'Keep all' },
])
function bulkSet(k: RollAction) {
  Object.keys(R).forEach((id) => R[id].on && (R[id] = { ...R[id], act: k }))
  confirming.value = false
}
function toggleAll() {
  const v = !all.value
  Object.keys(R).forEach((id) => (R[id] = { ...R[id], on: v }))
}
function suggest() {
  rows.value.forEach((r) => {
    const t = ws.task(r.id)
    if (!t) return
    const s = suggestRoll(t)
    R[r.id] = { ...R[r.id], act: s.act, ...(s.date ? { date: s.date } : {}) }
    sug[r.id] = suggestionLabel(s)
  })
  ui.toast('Suggestions filled in · nothing applied yet', 'cloud')
}

const L = computed<Record<RollAction, string>>(() => ({
  today: 'to Today', tomorrow: 'to Tomorrow', sel: 'to ' + fmtDate(sd.value), date: 'to picked dates', keep: 'kept on original date',
}))
const summary = computed(() =>
  (Object.keys(cnt.value) as RollAction[])
    .filter((k) => cnt.value[k])
    .map((k) => cnt.value[k] + ' ' + L.value[k])
    .join(', '),
)
function confirm() {
  let n = 0
  ws.tasks.slice().forEach((t) => {
    const o = R[t.id]
    if (!o || !o.on || t.done) return
    n++
    applyRoll(t, o, sd.value)
  })
  confirming.value = false
  ui.close('roll')
  ui.toast(`${n} task${n === 1 ? '' : 's'} updated · start dates kept`, 'event_repeat')
}
</script>

<template>
  <GlassDialog name="roll" label="Carry-over tasks" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-start gap-3 pb-2.5 pl-[18px] pr-3 pt-4">
        <span class="grid h-10 w-10 flex-none place-items-center rounded-xl bg-accent-soft text-accent"><span class="ms text-[22px]">calendar_clock</span></span>
        <div class="flex flex-1 flex-col gap-0.5">
          <span class="text-[1.05em] font-[680]">Carry-over tasks</span>
          <span class="text-[.84em] text-text2 [text-wrap:pretty]"
            >Unfinished tasks stay on their original dates until you move them. Only the scheduled date changes; start dates, descriptions, tags, notes and history are
            kept.</span
          >
        </div>
        <button
          aria-label="Later"
          data-tip="Decide later"
          class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2"
          @click="close"
        >
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <div v-if="!rows.length" class="px-5 py-10 text-center text-text2">
      <span class="ms text-[40px] text-ok">task_alt</span>
      <div class="mt-2 font-semibold">All caught up</div>
      <div class="text-[.86em] text-text3">No unfinished tasks from previous days.</div>
    </div>
    <template v-else>
      <div class="flex flex-none flex-wrap items-center gap-2 px-4 pb-2 pt-1.5">
        <button class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[.84em] font-[550]" @click="toggleAll">
          <span class="ms text-[20px] text-accent">{{ all ? 'check_circle' : 'radio_button_unchecked' }}</span>{{ sel }} of {{ rows.length }} selected
        </button>
        <span class="flex-1" />
        <button
          v-for="b in bulk"
          :key="b.k"
          class="h-7 cursor-pointer whitespace-nowrap rounded-[14px] border-0 bg-fill px-2.5 text-[.78em] font-[550]"
          @click="bulkSet(b.k)"
        >
          {{ b.l }}
        </button>
      </div>
      <div class="flex flex-none flex-wrap items-center gap-1.5 px-4 pb-2.5">
        <span v-for="c in counts" :key="c.k" class="inline-flex h-6 items-center gap-[5px] rounded-xl bg-fill px-[9px] text-[.74em] text-text2"
          >{{ c.l }}<b class="tabular-nums text-text">{{ c.n }}</b></span
        >
        <span class="flex-1" />
        <button
          data-tip="Bubbles fills in suggestions; nothing is applied until you confirm"
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-2xl border-0 bg-accent-soft pl-1.5 pr-3 text-[.78em] font-semibold text-accent"
          @click="suggest"
        >
          <BubblesMascot :size="26" :state="Object.keys(sug).length ? 'awaiting' : 'idle'" />Ask Bubbles
        </button>
      </div>
      <ScrollArea content-class="flex flex-col gap-1.5 px-3 pb-3 [&>*]:flex-none">
        <div
          v-for="r in rows"
          :key="r.id"
          class="flex flex-col gap-2 rounded-r2 bg-fill p-3 transition-opacity duration-200"
          :style="{ opacity: r.o.on ? 1 : 0.55 }"
        >
          <div class="flex items-start gap-2.5">
            <button
              role="checkbox"
              :aria-checked="r.o.on"
              aria-label="Select task"
              class="cursor-pointer border-0 bg-transparent p-0"
              :style="{ color: r.o.on ? 'var(--accent)' : 'var(--text3)' }"
              @click="setR(r.id, { on: !r.o.on })"
            >
              <span class="ms text-[22px]">{{ r.o.on ? 'check_circle' : 'radio_button_unchecked' }}</span>
            </button>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="text-[.92em] font-semibold">{{ r.title }}</span>
              <span class="text-[.76em] text-text3">{{ r.from }}</span>
              <span v-if="r.rolls" class="text-[.74em]" :style="{ color: r.rollsC }">{{ r.rolls }}</span>
              <span v-if="r.sug" class="text-[.74em] text-accent">{{ r.sug }}</span>
              <button
                v-if="r.rem && r.remId"
                class="cursor-pointer self-start border-0 bg-transparent p-0 text-left text-[.74em] text-text2 underline"
                @click="act.openReminder(r.remId, null)"
              >
                {{ r.rem }}
              </button>
            </div>
            <div class="flex max-w-[45%] flex-wrap justify-end gap-x-2 gap-y-1 pt-0.5">
              <span v-for="tg in r.tags" :key="tg.name" class="inline-flex items-center gap-1 text-[.72em] text-text2">
                <span class="h-[7px] w-[7px] rounded-full" :style="{ background: tg.c }" />{{ tg.name }}
              </span>
              <span v-if="r.notesN" aria-label="Attached notes" class="inline-flex items-center gap-0.5 text-[.72em] text-accent"
                ><span class="ms text-[14px]">description</span>{{ r.notesN }}</span
              >
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 pl-8">
            <div class="flex max-w-full overflow-x-auto rounded-[9px] bg-fill p-0.5 [scrollbar-width:none]">
              <button
                v-for="o in opts"
                :key="o.k"
                class="h-7 flex-none cursor-pointer whitespace-nowrap rounded-[7px] border-0 px-2.5 text-[.78em] font-[550]"
                :style="{
                  background: r.o.act === o.k ? 'var(--glass-strong)' : 'transparent',
                  boxShadow: r.o.act === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
                  color: r.o.act === o.k ? 'var(--text)' : 'var(--text2)',
                }"
                @click="setR(r.id, { act: o.k, on: true })"
              >
                {{ o.l }}
              </button>
            </div>
            <input
              v-if="r.o.act === 'date'"
              type="date"
              :value="r.o.date"
              aria-label="Custom date"
              class="h-8 rounded-lg border border-solid border-sep bg-glass-strong px-2"
              @change="setR(r.id, { date: ($event.target as HTMLInputElement).value })"
            />
          </div>
        </div>
      </ScrollArea>
      <div v-if="!confirming" class="flex flex-none justify-end gap-2 border-t border-sep px-4 pb-4 pt-3">
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('roll')">Cancel</button>
        <button
          class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent"
          :style="{ opacity: sel ? 1 : 0.45 }"
          @click="sel && (confirming = true)"
        >
          {{ sel ? `Review ${sel} change${sel > 1 ? 's' : ''}` : 'Select tasks' }}
        </button>
      </div>
      <div v-else role="alertdialog" aria-label="Confirm carry-over" class="flex flex-none flex-col gap-2.5 border-t border-sep bg-accent-soft px-4 pb-4 pt-3.5" style="animation: upIn 0.2s">
        <div class="flex items-start gap-2.5">
          <span class="ms text-[20px] text-accent">calendar_clock</span>
          <div class="flex flex-1 flex-col gap-0.5">
            <span class="text-[.92em] font-[650]">Apply these changes?</span>
            <span class="text-[.82em] text-text2 [text-wrap:pretty]"
              >{{ summary }}. Start dates, descriptions, tags, notes and history stay as they are. Each move is recorded in Timeline.</span
            >
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-glass-strong px-4 font-[550]" @click="confirming = false">Back</button>
          <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent" @click="confirm">Confirm and apply</button>
        </div>
      </div>
    </template>
  </GlassDialog>
</template>
