<script setup lang="ts">
/** New / edit calendar event. */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, fmtDate, fmtTime, fromMinutes, relDate, toMinutes } from '@/lib/date'
import { tagColor, uid } from '@/lib/util'
import { useCalendar } from './store'
import type { CalEvent, ISODate } from '@/types'

const props = defineProps<{ id?: string; init?: { title?: string; date?: ISODate; start?: string; time?: string } }>()
const ui = useUi()
const theme = useTheme()
const ws = useWorkspace()
const cal = useCalendar()

const HUES = [255, 150, 25, 340, 75, 200, 290]

interface Form {
  id: string | null
  title: string
  date: ISODate
  start: string
  end: string
  allDay: boolean
  h: number
  src: CalEvent['src']
  err: string
}
const f = reactive<Form>({ id: null, title: '', date: TODAY, start: '10:00', end: '11:00', allDay: false, h: 255, src: 'local', err: '' })

function load() {
  const e = props.id ? ws.event(props.id) : undefined
  if (e) {
    Object.assign(f, { id: e.id, title: e.title, date: e.date, start: e.start || '09:00', end: e.end || '10:00', allDay: e.allDay, h: e.h, src: e.src, err: '' })
    return
  }
  const pre = props.init || {}
  const t = pre.start || pre.time
  Object.assign(f, {
    id: null,
    title: pre.title || '',
    date: pre.date || (ui.tab === 'calendar' ? cal.sel : TODAY),
    start: t || '10:00',
    end: t ? fromMinutes(Math.min(toMinutes(t) + 60, 1439)) : '11:00',
    allDay: false,
    h: 255,
    src: 'local',
    err: '',
  })
}
watch(() => [props.id, props.init], load, { immediate: true })

const head = computed(() => (f.id ? 'Edit event' : 'New event'))
const srcLabel = computed(() => (f.src === 'google' ? 'Google Calendar · sample sync' : 'Workspace calendar'))
const hues = computed(() =>
  HUES.map((h) => {
    const c = tagColor(h, theme.dark)
    return { h, c, ring: f.h === h ? `0 0 0 2px var(--bg), 0 0 0 4px ${c}` : 'none' }
  }),
)

const titleEl = ref<HTMLInputElement | null>(null)
onMounted(() => setTimeout(() => titleEl.value?.focus(), 80))

function save() {
  if (!f.title.trim()) {
    f.err = 'Add a title'
    return
  }
  const e: CalEvent = {
    id: f.id || uid('e'),
    title: f.title.trim(),
    date: f.date,
    start: f.allDay ? null : f.start,
    end: f.allDay ? null : f.end,
    allDay: f.allDay,
    h: f.h,
    src: f.src || 'local',
  }
  if (f.id) ws.events = ws.events.map((x) => (x.id === f.id ? e : x))
  else ws.events = [...ws.events, e]
  ui.close('evt')
  if (!f.id) {
    ws.addLog('event', e.title, { k: 'event', id: e.id }, fmtDate(e.date) + (e.allDay ? ' · all day' : ', ' + fmtTime(e.start) + ' – ' + fmtTime(e.end)))
    ui.toast('Event added to ' + relDate(e.date), 'event')
  } else ui.toast('Event updated', 'event')
}
function del() {
  ws.events = ws.events.filter((e) => e.id !== f.id)
  ui.close('evt')
  ui.toast('Event deleted', 'delete')
}
</script>

<template>
  <GlassDialog name="evt" :label="head" size="S" body-class="flex flex-col gap-[14px] px-[18px] pb-[18px] pt-[14px]">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 px-[18px] pt-4">
        <div class="flex flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">{{ head }}</span>
          <span class="text-[.76em] text-text3">{{ srcLabel }}</span>
        </div>
        <button v-if="f.id" aria-label="Delete event" class="evt-del" @click="del">
          <span class="ms text-[20px]">delete</span>
        </button>
        <button aria-label="Close" class="evt-close" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>
    <input
      ref="titleEl"
      v-model="f.title"
      aria-label="Event title"
      v-writing="{ id: `event:${props.id || 'new'}:title` }"
      placeholder="Event title"
      class="border-0 border-b border-solid border-sep bg-transparent pb-2.5 pt-1 text-[1.15em] font-[650]"
    />
    <span v-if="f.err" class="-mt-2 text-[.82em] text-bad">{{ f.err }}</span>
    <input v-model="f.date" type="date" aria-label="Date" class="evt-field" />
    <div class="flex items-center gap-2.5">
      <span class="flex-1 text-[.9em]">All day</span>
      <SwitchToggle v-model="f.allDay" label="All day" />
    </div>
    <div v-if="!f.allDay" class="grid grid-cols-2 gap-2.5">
      <input v-model="f.start" type="time" aria-label="Start" class="evt-field" />
      <input v-model="f.end" type="time" aria-label="End" class="evt-field" />
    </div>
    <div class="flex gap-2.5">
      <button
        v-for="x in hues"
        :key="x.h"
        aria-label="Color"
        class="h-6 w-6 cursor-pointer rounded-full border-0"
        :style="{ background: x.c, boxShadow: x.ring }"
        @click="f.h = x.h"
      />
    </div>
    <div class="flex justify-end gap-2">
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('evt')">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent" @click="save">Save</button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.evt-field {
  height: 38px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
.evt-close,
.evt-del {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
  color: var(--text2);
}
.evt-close {
  background: var(--fill);
}
.evt-del {
  background: transparent;
}
.evt-del:hover {
  color: var(--bad);
}
</style>
