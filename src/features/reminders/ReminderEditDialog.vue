<script setup lang="ts">
/** New / edit reminder: title, notes, date/time, repeat rules with a preview, priority, notify-by and link. */
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { makeReminder } from '@/data/seed'
import { DOW, TODAY, addDays, fmtDate, fmtTime, pad, parseISO } from '@/lib/date'
import { endLabel, nextOccurrence, occurrenceTime, recurrenceLabel } from './recurrence'
import { applyEdit, askDeleteReminder, createReminder, type ReminderData } from './actions'
import type { ISODate, ItemLink, RecFreq, Recurrence, Reminder } from '@/types'

const props = defineProps<{
  id?: string | null
  occ?: ISODate | null
  init?: { title?: string; date?: ISODate; time?: string; link?: ItemLink | null }
}>()
const ui = useUi()
const ws = useWorkspace()

interface Form {
  id: string | null
  occ: ISODate | null
  title: string
  desc: string
  date: ISODate
  time: string
  freq: RecFreq
  interval: number | string
  days: number[]
  monthDay: number | string
  unit: Recurrence['unit']
  endType: Recurrence['end']['type']
  endDate: ISODate
  endCount: number | string
  priority: Reminder['priority']
  notify: string[]
  link: string
  err: string
}
const f = reactive<Form>({} as Form)

function load() {
  const id = props.id || null
  const occ = props.occ || null
  const pre = props.init || {}
  const r = id
    ? ws.reminder(id)
    : makeReminder('', '', { date: pre.date || TODAY, time: pre.time || pad((new Date().getHours() + 1) % 24) + ':00', link: pre.link || null })
  if (!r) return
  const c = r.rec
  Object.assign(f, {
    id,
    occ: r.rec.freq !== 'none' ? occ : null,
    title: (id && occ && r.over[occ]?.title) || r.title || pre.title || '',
    desc: r.desc,
    date: (r.rec.freq !== 'none' && occ) || r.date,
    time: occ ? occurrenceTime(r, occ) : r.time,
    freq: c.freq,
    interval: c.interval,
    days: c.days.length ? [...c.days] : [parseISO(r.date).getDay()],
    monthDay: c.monthDay || parseISO(r.date).getDate(),
    unit: c.unit || 'day',
    endType: c.end.type,
    endDate: c.end.date || addDays(TODAY, 90),
    endCount: c.end.count || 10,
    priority: r.priority,
    notify: [...r.notify],
    link: r.link ? r.link.k + ':' + r.link.id : '',
    err: '',
  } satisfies Form)
}
watch(() => [props.id, props.occ, props.init], load, { immediate: true })

const titleEl = ref<HTMLInputElement | null>(null)
onMounted(() => setTimeout(() => titleEl.value?.focus(), 80))

const head = computed(() => (f.id ? 'Edit reminder' : 'New reminder'))
const occL = computed(() => (f.occ ? 'Editing the occurrence on ' + fmtDate(f.occ) : ''))

const FR: [RecFreq, string][] = [
  ['none', 'Once'], ['hourly', 'Hourly'], ['daily', 'Daily'], ['weekdays', 'Weekdays'],
  ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['custom', 'Custom'],
]
const chip = (a: boolean) => ({ background: a ? 'var(--accent)' : 'var(--fill)', color: a ? 'var(--on-accent)' : 'var(--text)' })
const seg = (a: boolean) => ({
  background: a ? 'var(--glass-strong)' : 'transparent',
  boxShadow: a ? 'var(--sh-sm), var(--hl)' : 'none',
  color: a ? 'var(--text)' : 'var(--text2)',
})

const rec = (): Recurrence => ({
  freq: f.freq,
  interval: Math.max(1, +f.interval || 1),
  days: f.days,
  monthDay: +f.monthDay || null,
  unit: f.unit,
  end: { type: f.endType, date: f.endDate, count: +f.endCount || 1 },
})
/** a throwaway reminder for the summary and the next-occurrences preview */
const tmp = computed(() =>
  makeReminder('tmp', f.title, {
    date: f.date,
    time: f.time,
    rec: { freq: f.freq, interval: +f.interval || 1, days: f.days, monthDay: +f.monthDay, unit: f.unit, end: { type: f.endType, date: f.endDate, count: +f.endCount || 1 } },
  }),
)
const occs = computed(() => {
  const out: { key: string; l: string }[] = []
  if (!f.date) return out
  let cur = nextOccurrence(tmp.value, f.date, true)
  while (cur && out.length < 5) {
    out.push({ key: cur, l: fmtDate(cur) + (f.freq === 'hourly' ? ' · every ' + (+f.interval > 1 ? f.interval + 'h' : 'hour') : ', ' + fmtTime(f.time)) })
    if (f.freq === 'none') break
    cur = nextOccurrence(tmp.value, cur, false)
  }
  return out
})
const summary = computed(() =>
  f.freq === 'none' ? 'Once on ' + fmtDate(f.date) + ', ' + fmtTime(f.time) : recurrenceLabel(tmp.value) + endLabel(tmp.value) + ', starting ' + fmtDate(f.date),
)
const UNIT: Partial<Record<RecFreq, string>> = { hourly: 'hours', daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }
const unitL = computed(() => UNIT[f.freq] || '')
const showInt = computed(() => !!unitL.value || f.freq === 'custom')
const days = computed(() => [0, 1, 2, 3, 4, 5, 6].map((i) => (i + 1) % 7).map((i) => ({ i, l: DOW[i].slice(0, 2), on: f.days.includes(i) })))
function toggleDay(i: number) {
  f.days = f.days.includes(i) ? (f.days.length > 1 ? f.days.filter((x) => x !== i) : f.days) : [...f.days, i]
}
const NOTIF: [string, string, string][] = [['banner', 'Banner', 'web_asset'], ['sound', 'Sound', 'volume_up'], ['email', 'Email', 'mail']]
function toggleNotify(k: string) {
  f.notify = f.notify.includes(k) ? f.notify.filter((x) => x !== k) : [...f.notify, k]
}
const links = computed(() => [
  { v: '', l: 'Not linked' },
  ...ws.tasks.filter((t) => !t.done || 'task:' + t.id === f.link).map((t) => ({ v: 'task:' + t.id, l: 'Task · ' + t.title })),
  ...ws.notes.map((n) => ({ v: 'note:' + n.id, l: 'Note · ' + (n.title || 'Untitled') })),
  ...ws.events.map((e) => ({ v: 'event:' + e.id, l: 'Event · ' + e.title + ' (' + fmtDate(e.date) + ')' })),
])

function save() {
  if (!f.title.trim()) {
    f.err = 'Add a title'
    return
  }
  const [lk, lid] = f.link ? f.link.split(':') : []
  const link: ItemLink | null = f.link ? { k: lk as ItemLink['k'], id: lid } : null
  const data: ReminderData = { title: f.title.trim(), desc: f.desc, time: f.time, rec: rec(), priority: f.priority, notify: f.notify, link, date: f.date }
  if (!f.id) {
    createReminder(data)
    ui.close('remEdit')
    return
  }
  const r = ws.reminder(f.id)
  if (!r) return
  if (r.rec.freq !== 'none' && f.occ) {
    ui.open('scope', { kind: 'edit', id: f.id, occ: f.occ, data })
    return
  }
  applyEdit(f.id, 'all', data)
  ui.close('remEdit')
}
const del = () => f.id && askDeleteReminder(f.id, f.occ)
</script>

<template>
  <GlassDialog name="remEdit" :label="head" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 pb-1.5 pl-[18px] pr-3 pt-3.5">
        <div class="flex flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">{{ head }}</span>
          <span v-if="occL" class="text-[.78em] text-text2">{{ occL }}</span>
        </div>
        <button v-if="f.id" aria-label="Delete reminder" data-tip="Delete" class="re-hb re-del" @click="del">
          <span class="ms text-[20px]">delete</span>
        </button>
        <button aria-label="Close" class="re-hb bg-fill" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <ScrollArea content-class="flex flex-col gap-[14px] px-[18px] pb-4 pt-1.5">
      <input
        ref="titleEl"
        v-model="f.title"
        aria-label="Reminder title"
        v-writing="{ id: `reminder:${props.id || 'new'}:title` }"
        placeholder="Remind me to…"
        class="w-full border-0 border-b border-solid border-sep bg-transparent pb-2.5 pt-1.5 text-[1.2em] font-[650]"
      />
      <span v-if="f.err" class="-mt-2 text-[.82em] text-bad">{{ f.err }}</span>
      <textarea v-model="f.desc" v-writing="{ id: `reminder:${props.id || 'new'}:desc` }" aria-label="Description" placeholder="Notes" rows="2" class="resize-none rounded-r3 border-0 bg-fill px-3 py-2.5" />
      <div class="grid grid-cols-2 gap-2.5">
        <label class="flex flex-col gap-[5px]">
          <span class="re-lbl">Date</span>
          <input v-model="f.date" type="date" class="re-field" />
        </label>
        <label class="flex flex-col gap-[5px]">
          <span class="re-lbl">Time</span>
          <input v-model="f.time" type="time" class="re-field" />
        </label>
      </div>

      <div class="flex flex-col gap-2">
        <span class="re-lbl flex items-center gap-1.5"><span class="ms text-[15px]">repeat</span>Repeat</span>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="[k, l] in FR"
            :key="k"
            class="h-[30px] cursor-pointer rounded-[15px] border-0 px-3 text-[.8em] font-semibold"
            :style="chip(f.freq === k)"
            @click="f.freq = k"
          >
            {{ l }}
          </button>
        </div>
        <div v-if="f.freq !== 'none'" class="flex flex-col gap-2.5 rounded-r2 bg-fill p-3">
          <div v-if="showInt" class="flex items-center gap-2 text-[.88em]">
            <span>Every</span>
            <input v-model="f.interval" type="number" min="1" aria-label="Interval" class="re-sm w-16" />
            <MenuSelect
              v-if="f.freq === 'custom'"
              v-model="f.unit"
              variant="chip"
              label="Unit"
              :options="[
                { value: 'day', label: 'days' },
                { value: 'week', label: 'weeks' },
                { value: 'month', label: 'months' },
              ]"
            />
            <span>{{ unitL }}</span>
          </div>
          <div v-if="f.freq === 'weekly'" class="flex gap-1">
            <button
              v-for="dd in days"
              :key="dd.i"
              :aria-label="dd.l"
              class="h-8 w-9 cursor-pointer rounded-[9px] border-0 text-[.78em] font-semibold"
              :style="chip(dd.on)"
              @click="toggleDay(dd.i)"
            >
              {{ dd.l }}
            </button>
          </div>
          <div v-if="f.freq === 'monthly'" class="flex items-center gap-2 text-[.88em]">
            <span>On day</span>
            <input v-model="f.monthDay" type="number" min="1" max="31" aria-label="Day of month" class="re-sm w-16" />
            <span>of the month</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[.88em]">
            <span>Ends</span>
            <div class="flex rounded-[9px] bg-fill p-0.5">
              <button
                v-for="o in [
                  { k: 'never', l: 'Never' },
                  { k: 'on', l: 'On date' },
                  { k: 'after', l: 'After' },
                ] as const"
                :key="o.k"
                class="h-7 cursor-pointer rounded-[7px] border-0 px-2.5 text-[.84em] font-[550]"
                :style="seg(f.endType === o.k)"
                @click="f.endType = o.k"
              >
                {{ o.l }}
              </button>
            </div>
            <input v-if="f.endType === 'on'" v-model="f.endDate" type="date" aria-label="End date" class="re-sm" />
            <span v-if="f.endType === 'after'" class="flex items-center gap-1.5">
              <input v-model="f.endCount" type="number" min="1" aria-label="Occurrences" class="re-sm w-16" />times
            </span>
          </div>
        </div>
        <div class="flex flex-col gap-1 text-[.8em] text-text2">
          <span class="font-semibold">{{ summary }}</span>
          <div class="flex flex-wrap gap-x-2.5 gap-y-1 text-text3">
            <span v-for="o in occs" :key="o.key">{{ o.l }}</span>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <span class="re-lbl w-16">Priority</span>
        <div class="flex rounded-[9px] bg-fill p-0.5">
          <button
            v-for="o in [
              { k: 'low', l: 'Low' },
              { k: 'medium', l: 'Medium' },
              { k: 'high', l: 'High' },
            ] as const"
            :key="o.k"
            class="h-[30px] cursor-pointer rounded-[7px] border-0 px-3 text-[.82em] font-[550]"
            :style="seg(f.priority === o.k)"
            @click="f.priority = o.k"
          >
            {{ o.l }}
          </button>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <span class="re-lbl w-16">Notify by</span>
        <div class="flex gap-1.5">
          <button
            v-for="[k, l, i] in NOTIF"
            :key="k"
            class="flex h-[30px] cursor-pointer items-center gap-[5px] rounded-[15px] border-0 px-2.5 text-[.8em] font-[550]"
            :style="chip(f.notify.includes(k))"
            @click="toggleNotify(k)"
          >
            <span class="ms text-[16px]">{{ i }}</span>{{ l }}
          </button>
        </div>
      </div>
      <div class="flex flex-col gap-[5px]">
        <span class="re-lbl">Linked to</span>
        <MenuSelect v-model="f.link" label="Linked to" :options="links.map((o) => ({ value: o.v, label: o.l }))" />
      </div>
    </ScrollArea>

    <div class="flex flex-none justify-end gap-2 border-t border-sep px-4 pb-4 pt-3">
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('remEdit')">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent" @click="save">Save</button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.re-lbl {
  font-size: 0.76em;
  color: var(--text2);
  font-weight: 550;
}
.re-field {
  height: 38px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
.re-sm {
  height: 32px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid var(--sep);
  background: var(--glass-strong);
}
.re-hb {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.re-del {
  background: transparent;
}
.re-del:hover {
  color: var(--bad);
  background: var(--hover);
}
</style>
