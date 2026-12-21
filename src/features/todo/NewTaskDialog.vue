<script setup lang="ts">
/** New task form (/n): title, description, tags (pick or create), checklist, scheduled date/time, start, duration, reminder and notes. */
import { onMounted, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useActions, type NewTaskInit } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, addDays } from '@/lib/date'
import { createTask, newTaskForm } from './tasks'
import TagCreate from '@/components/ui/TagCreate.vue'
import ChecklistEditor from './ChecklistEditor.vue'

const props = defineProps<{ init?: NewTaskInit }>()
const ui = useUi()
const ws = useWorkspace()
const act = useActions()

const f = reactive(newTaskForm(props.init || {}))
const err = ref('')
const titleEl = ref<HTMLInputElement | null>(null)
onMounted(() => setTimeout(() => titleEl.value?.focus(), 80))

const quick = [
  { k: TODAY, l: 'Today' },
  { k: addDays(TODAY, 1), l: 'Tomorrow' },
]
function setDate(v: string) {
  f.date = v
  f.startDate = v
}
function toggleTag(g: string) {
  f.tags = f.tags.includes(g) ? f.tags.filter((x) => x !== g) : [...f.tags, g]
}
/** a tag typed in "New tag": added to the workspace and applied to this task */
function newTag(name: string) {
  ws.ensureTag(name)
  if (!f.tags.includes(name)) f.tags = [...f.tags, name]
}
function create() {
  if (!f.title.trim()) {
    err.value = 'Add a title to create the task'
    return
  }
  createTask(f)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    create()
  }
}
function newNote() {
  act.newNote({ onCreated: (id) => (f.noteIds = [...f.noteIds, id]) })
}
/** The notes picker gets taskId 'new' and an `onAttach(ids)` callback that adds the picked notes to this draft. */
function attach() {
  ui.open('notePick', { taskId: 'new', selected: f.noteIds, onAttach: (ids: string[]) => (f.noteIds = [...f.noteIds, ...ids.filter((i) => !f.noteIds.includes(i))]) })
}
</script>

<template>
  <GlassDialog name="newTask" label="New task" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 pb-1 pl-[18px] pr-3 pt-3.5">
        <span class="text-[1.05em] font-[680]">New task</span>
        <span class="text-[.8em] text-text3">/n</span>
        <span class="flex-1" />
        <button aria-label="Close" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <ScrollArea content-class="flex flex-col gap-3.5 px-[18px] pb-4 pt-2 [&>*]:flex-none">
      <input
        ref="titleEl"
        v-model="f.title"
        aria-label="Task title"
        v-writing="{ id: 'newtask:title' }"
        placeholder="What needs doing?"
        class="w-full border-0 border-b border-solid border-sep bg-transparent pb-2.5 pt-1.5 text-[1.25em] font-[650]"
        @input="err = ''"
        @keydown="onKey"
      />
      <span v-if="err" class="-mt-2 text-[.82em] text-bad">{{ err }}</span>
      <textarea v-model="f.desc" v-writing="{ id: 'newtask:desc' }" aria-label="Description" placeholder="Description" rows="2" class="resize-none rounded-r3 border-0 bg-fill px-3 py-2.5 leading-normal" />
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="g in ws.tags"
          :key="g.id"
          class="inline-flex h-7 cursor-pointer items-center gap-[5px] rounded-[14px] border border-solid px-2.5 text-[.8em] font-[550]"
          :style="{
            borderColor: f.tags.includes(g.id) ? ws.tagCol(g.id) : 'var(--sep)',
            background: f.tags.includes(g.id) ? ws.tagBg(g.id) : 'transparent',
          }"
          @click="toggleTag(g.id)"
        >
          <span class="h-[7px] w-[7px] rounded-full" :style="{ background: ws.tagCol(g.id) }" />{{ g.id }}
        </button>
        <TagCreate :existing="ws.tags.map((g) => g.id)" @create="newTag" />
      </div>
      <ChecklistEditor writing="newtask:check" :model-value="f.checklist || []" @update:model-value="(v) => (f.checklist = v)" />
      <div class="flex flex-col gap-1.5">
        <span class="text-[.76em] font-[550] text-text2">Scheduled</span>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex rounded-[10px] bg-fill p-0.5">
            <button
              v-for="o in quick"
              :key="o.k"
              class="h-8 cursor-pointer rounded-lg border-0 px-3.5 text-[.84em] font-[550]"
              :style="{
                background: f.date === o.k ? 'var(--glass-strong)' : 'transparent',
                boxShadow: f.date === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
                color: f.date === o.k ? 'var(--text)' : 'var(--text2)',
              }"
              @click="setDate(o.k)"
            >
              {{ o.l }}
            </button>
          </div>
          <input type="date" :value="f.date" aria-label="Scheduled date" class="nt-field" @input="setDate(($event.target as HTMLInputElement).value)" />
          <input v-model="f.time" type="time" aria-label="Time (optional)" class="nt-field" />
        </div>
      </div>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Start date</span>
          <input v-model="f.startDate" type="date" class="nt-field" />
        </label>
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Start time</span>
          <input v-model="f.startTime" type="time" class="nt-field" />
        </label>
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Duration (min)</span>
          <input v-model="f.dur" type="number" min="5" step="5" class="nt-field" />
        </label>
      </div>
      <div class="flex items-center gap-2.5">
        <span class="ms text-[20px] text-text2">notifications</span>
        <span class="flex-1 text-[.9em]">Remind me</span>
        <input
          v-if="f.remind"
          v-model="f.remTime"
          type="time"
          aria-label="Reminder time"
          class="h-8 rounded-r3 border border-solid border-sep bg-fill px-2"
        />
        <SwitchToggle v-model="f.remind" label="Remind me" />
      </div>
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-1.5">
          <span class="text-[.9em] font-semibold">Notes</span>
          <span class="flex-1" />
          <button aria-label="Attach existing note" data-tip="Attach existing note" class="note-btn" @click="attach">
            <span class="ms text-[18px]">link</span>
          </button>
          <button aria-label="Create and attach note" data-tip="Create and attach note" class="note-btn" @click="newNote">
            <span class="ms text-[18px]">note_add</span>
          </button>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="id in f.noteIds" :key="id" class="inline-flex h-[30px] items-center gap-1.5 rounded-[15px] bg-fill pl-2.5 pr-1 text-[.82em]">
            <span class="ms text-[15px] text-accent">sticky_note_2</span>
            <button class="cursor-pointer border-0 bg-transparent p-0" @click="act.openNote(id)">{{ ws.noteTitle(id) }}</button>
            <button
              aria-label="Remove"
              class="grid h-[22px] w-[22px] cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3"
              @click="f.noteIds = f.noteIds.filter((x) => x !== id)"
            >
              <span class="ms text-[15px]">close</span>
            </button>
          </span>
        </div>
      </div>
    </ScrollArea>
    <div class="flex flex-none justify-end gap-2 border-t border-sep px-4 pb-4 pt-3">
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('newTask')">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent" @click="create">Create task</button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.nt-field {
  height: 36px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
.note-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  display: grid;
  place-items: center;
  cursor: pointer;
}
</style>
