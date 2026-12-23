<script setup lang="ts">
/**
 * A trip's details: description and notes, linked notes, preparation tasks (a to-do with a
 * checklist), publishing scheduled visits to the Calendar with reminders (one event per visit,
 * moved when the visit moves), duplicating, completing.
 */
import { computed, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useActions } from '@/features/actions'
import { fmtDate, fmtTime } from '@/lib/date'
import { addDaysIso, isIsoDate } from './engine'
import { usePlaces } from './store'

const props = defineProps<{ tripId: string }>()
const ui = useUi()
const ws = useWorkspace()
const act = useActions()
const pl = usePlaces()
const d = computed(() => pl.details[props.tripId] ?? null)
const t = computed(() => pl.trip(props.tripId))

const desc = ref(t.value?.description ?? '')
const notes = ref(t.value?.notes ?? '')
watch(t, (x) => {
  if (x) {
    desc.value = x.description
    notes.value = x.notes
  }
})
function saveText() {
  const x = t.value
  if (x && (desc.value !== x.description || notes.value !== x.notes)) void pl.patchTrip(x, { description: desc.value, notes: notes.value })
}

/* notes */
const linked = computed(() => (t.value?.note_ids ?? []).map((id) => ws.notes.find((n) => n.id === id)).filter((n) => !!n))
function linkNotes() {
  const x = t.value
  if (!x) return
  ui.open('notePick', { taskId: 'new', label: x.name, selected: x.note_ids, onAttach: (ids: string[]) => void Promise.all(ids.map((n) => pl.linkNote('trip', x.id, n, true))) })
}
function newNote() {
  const x = t.value
  if (x) act.newNote({ title: x.name, onCreated: (n) => void pl.linkNote('trip', x.id, n, true) })
}

/* preparation tasks */
const tasks = computed(() => (t.value?.task_ids ?? []).map((id) => ws.task(id)).filter((x) => !!x))
const taskTitle = ref('')
const taskItems = ref('')
async function addTask() {
  const x = t.value
  if (!x || !taskTitle.value.trim()) return
  const due = x.start_date ? addDaysIso(x.start_date, -1) : null
  await pl.addPrepTask(x, taskTitle.value.trim(), taskItems.value.split('\n').map((s) => s.trim()), due)
  taskTitle.value = ''
  taskItems.value = ''
}

/* calendar and reminders */
const scheduled = computed(() => (d.value?.stops ?? []).filter((s) => s.day).sort((a, b) => (a.day! + (a.time ?? '')).localeCompare(b.day! + (b.time ?? ''))))
const pub = ref<Set<string>>(new Set())
watch(scheduled, (l) => (pub.value = new Set(l.filter((s) => !s.calendar_doc_id).map((s) => s.id))), { immediate: true })
const remind = ref(true)
async function publish() {
  await pl.publishToCalendar(props.tripId, [...pub.value], remind.value)
}
const inCal = (id: string | null) => !!id && ws.events.some((e) => e.id === id)

/* duplicate */
const dupName = ref(t.value ? `${t.value.name} (copy)` : '')
const dupStart = ref('')
async function duplicate() {
  const x = t.value
  if (!x || !dupName.value.trim()) return
  if (dupStart.value && !isIsoDate(dupStart.value)) return
  const n = await pl.duplicateTrip(x, dupName.value.trim(), dupStart.value || null)
  if (n) {
    ui.close('trip')
    ui.open('trip', { id: n.id })
  }
}
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-5 px-4 pb-8 pt-3">
    <template v-if="t">
      <label class="flex flex-col gap-1.5"><span class="label">Description</span><textarea v-model="desc" rows="2" class="field !h-auto py-2.5" @blur="saveText" /></label>
      <label class="flex flex-col gap-1.5"><span class="label">Notes</span><textarea v-model="notes" rows="4" class="field !h-auto py-2.5" placeholder="Tickets, stay, who’s coming…" @blur="saveText" /></label>
      <p v-if="t.start_location" class="m-0 text-[.86em] text-text2"><span class="ms align-middle text-[17px]">trip_origin</span> Starting from {{ t.start_location.name }}</p>

      <section class="flex flex-col gap-2" aria-label="Linked notes">
        <div class="flex items-center gap-2">
          <span class="label flex-1">Notes</span>
          <button class="chip" @click="linkNotes"><span class="ms text-[15px]">link</span>Link notes</button>
          <button class="chip" @click="newNote"><span class="ms text-[15px]">note_add</span>New note</button>
        </div>
        <p v-if="!linked.length" class="m-0 text-[.86em] text-text2">No notes linked.</p>
        <div v-for="n in linked" :key="n!.id" class="row">
          <button class="open" @click="act.openNote(n!.id)"><span class="ms text-[18px] text-text3">description</span><span class="min-w-0 flex-1 truncate">{{ n!.title || 'Untitled note' }}</span></button>
          <button class="icon-btn !h-8 !w-8" :aria-label="`Unlink ${n!.title || 'note'}`" @click="pl.linkNote('trip', t.id, n!.id, false)"><span class="ms text-[16px]">link_off</span></button>
        </div>
      </section>

      <section class="flex flex-col gap-2" aria-label="Preparation">
        <span class="label">Preparation</span>
        <div v-for="x in tasks" :key="x!.id" class="row">
          <button class="open" @click="act.openTask(x!.id)">
            <span class="ms text-[18px]" :class="x!.done ? 'text-ok' : 'text-text3'">{{ x!.done ? 'task_alt' : 'radio_button_unchecked' }}</span>
            <span class="min-w-0 flex-1 truncate">{{ x!.title }}</span>
            <span v-if="x!.checklist?.length" class="text-[.8em] text-text3">{{ x!.checklist.filter((c) => c.d).length }}/{{ x!.checklist.length }}</span>
          </button>
        </div>
        <input v-model="taskTitle" class="field" placeholder="New to-do, e.g. Pack for the trip" autocomplete="off" @keydown.enter.prevent="addTask" />
        <textarea v-if="taskTitle.trim()" v-model="taskItems" rows="3" class="field !h-auto py-2.5" placeholder="Checklist, one per line: tickets, charger, sunscreen" />
        <button v-if="taskTitle.trim()" class="btn btn-quiet self-start" @click="addTask"><span class="ms text-[18px]">add_task</span>Add to-do{{ t.start_date ? ` (due ${fmtDate(addDaysIso(t.start_date, -1))})` : '' }}</button>
      </section>

      <section class="flex flex-col gap-2" aria-label="Calendar">
        <span class="label">Calendar and reminders</span>
        <p v-if="!scheduled.length" class="m-0 text-[.86em] text-text2">Give places a day in the plan to put them in your Calendar.</p>
        <template v-else>
          <CheckBox v-for="s in scheduled" :key="s.id" :model-value="pub.has(s.id) || inCal(s.calendar_doc_id)" :disabled="inCal(s.calendar_doc_id)" @update:model-value="(v: boolean) => { const n = new Set(pub); v ? n.add(s.id) : n.delete(s.id); pub = n }">
            {{ pl.place(s.place_id)?.name ?? 'Visit' }} · {{ fmtDate(s.day!) }}{{ s.time ? ' ' + fmtTime(s.time) : '' }}<span v-if="inCal(s.calendar_doc_id)" class="ml-1 text-[.8em] text-text3">in Calendar</span>
          </CheckBox>
          <CheckBox v-model="remind">Remind me at the visit time (visits with a time)</CheckBox>
          <button class="btn btn-quiet self-start" :disabled="!pub.size" @click="publish"><span class="ms text-[18px]">event</span>Add {{ pub.size || '' }} to Calendar</button>
          <p class="m-0 text-[.76em] text-text3">Moving a visit later moves its Calendar entry and reminder; it never makes a second one.</p>
        </template>
      </section>

      <section class="flex flex-col gap-2" aria-label="Duplicate">
        <span class="label">Duplicate this trip</span>
        <div class="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input v-model="dupName" class="field" aria-label="Name of the copy" autocomplete="off" />
          <input v-model="dupStart" type="date" class="field" aria-label="New start date (optional)" />
          <button class="btn btn-quiet" :disabled="!dupName.trim()" @click="duplicate"><span class="ms text-[18px]">content_copy</span>Duplicate</button>
        </div>
        <p class="m-0 text-[.76em] text-text3">With a start date, every day shifts by the same amount; without one, all places go to Unscheduled.</p>
      </section>

      <div class="flex flex-wrap gap-2">
        <button class="btn btn-quiet" @click="pl.patchTrip(t, { status: t.status === 'completed' ? 'planned' : 'completed' })"><span class="ms text-[18px]">{{ t.status === 'completed' ? 'replay' : 'flag' }}</span>{{ t.status === 'completed' ? 'Reopen trip' : 'Mark trip completed' }}</button>
        <button class="btn btn-quiet text-bad" @click="ui.open('placesConfirm', { kind: 'trip', id: t.id })"><span class="ms text-[18px]">delete</span>Delete trip</button>
      </div>
    </template>
  </ScrollArea>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: 10px;
  background: var(--fill);
  padding: 2px 4px 2px 2px;
}
.open {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  padding: 6px 8px;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
</style>
