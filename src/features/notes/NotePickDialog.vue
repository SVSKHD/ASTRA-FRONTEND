<script setup lang="ts">
/**
 * Attach existing notes to a task. For the New task draft (taskId 'new'), pass
 * `selected` (its current note ids) and `onAttach` to receive the picked ids. Trips and places
 * use the same way, with `label` naming them.
 */
import { computed, onMounted, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { fmtDate } from '@/lib/date'
import { NT } from './markdown'
import { useNotes } from './store'

const props = defineProps<{ taskId?: string; selected?: string[]; onAttach?: (ids: string[]) => void; label?: string }>()
const ui = useUi()
const ws = useWorkspace()
const notes = useNotes()

const q = ref('')
const sel = ref<string[]>([])
const input = ref<HTMLInputElement | null>(null)
onMounted(() => setTimeout(() => input.value?.focus(), 80))

const isNew = computed(() => props.taskId === 'new' || !props.taskId)
const task = computed(() => (isNew.value ? undefined : ws.task(props.taskId)))
const target = computed(() => (isNew.value ? props.selected || [] : task.value?.noteIds || []))
// `label` names a non-task target (a trip or a place) that receives the ids through onAttach
const tt = computed(() => props.label || (isNew.value ? 'new task' : task.value?.title || 'task'))

const rows = computed(() => {
  const ql = q.value.toLowerCase()
  return ws.notes
    .filter((n) => !ql || (n.title + ' ' + NT(n)).toLowerCase().includes(ql))
    .map((n) => {
      const att = target.value.includes(n.id)
      const on = att || sel.value.includes(n.id)
      return {
        key: n.id,
        title: n.title || 'Untitled note',
        snip: NT(n).slice(0, 90) || n.check.map((c) => c.t).join(' · '),
        upd: fmtDate(n.updated.slice(0, 10)),
        att,
        on,
      }
    })
})
function toggle(id: string, att: boolean) {
  if (att) return
  sel.value = sel.value.includes(id) ? sel.value.filter((x) => x !== id) : [...sel.value, id]
}
const count = computed(() => sel.value.length)
function attach() {
  if (!count.value) return
  if (isNew.value) props.onAttach?.(sel.value)
  else notes.attach(props.taskId!, sel.value)
  ui.close('notePick')
}
function create() {
  ui.close('notePick')
  if (isNew.value) {
    const cb = props.onAttach
    notes.newNote({ onCreated: (id) => cb?.([id]) })
  } else notes.newNote({ attachTo: props.taskId })
}
</script>

<template>
  <GlassDialog name="notePick" label="Attach notes" size="M" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 pb-2 pl-[18px] pr-3 pt-3.5">
        <div class="flex flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Attach notes</span>
          <span class="text-[.8em] text-text2">Attach to “{{ tt }}”</span>
        </div>
        <button
          aria-label="Create and attach a new note"
          data-tip="New note"
          class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill"
          @click="create"
        >
          <span class="ms text-[19px]">note_add</span>
        </button>
        <button aria-label="Close" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>
    <label class="mx-4 mb-2 mt-1 flex h-[38px] flex-none items-center gap-2 rounded-xl bg-fill px-3">
      <span class="ms text-[19px] text-text3">search</span>
      <input type="search" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" ref="input" v-model="q" aria-label="Search notes" placeholder="Search notes" class="flex-1 border-0 bg-transparent" />
    </label>
    <ScrollArea content-class="px-2.5 pb-2.5">
      <div v-if="!rows.length" class="p-[30px] text-center text-text3">No matching notes</div>
      <button
        v-for="r in rows"
        :key="r.key"
        class="flex w-full cursor-pointer items-center gap-3 rounded-r3 border-0 bg-transparent px-2 py-2.5 text-left hover:bg-hover"
        :style="{ opacity: r.att ? 0.6 : 1 }"
        @click="toggle(r.key, r.att)"
      >
        <span class="ms text-[22px]" :style="{ color: r.on ? 'var(--accent)' : 'var(--text3)' }">{{ r.on ? 'check_circle' : 'radio_button_unchecked' }}</span>
        <span class="flex min-w-0 flex-1 flex-col gap-px">
          <span class="text-[.92em] font-semibold">{{ r.title }}</span>
          <span class="truncate text-[.78em] text-text3">{{ r.snip }}</span>
        </span>
        <span class="flex-none text-[.74em] text-text3">{{ r.att ? 'Attached' : '' }} {{ r.upd }}</span>
      </button>
    </ScrollArea>
    <div class="flex flex-none justify-end gap-2 border-t border-sep px-4 pb-4 pt-3">
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('notePick')">Cancel</button>
      <button
        class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent"
        :style="{ opacity: count ? 1 : 0.45 }"
        @click="attach"
      >
        {{ count ? `Attach ${count} note${count > 1 ? 's' : ''}` : 'Attach' }}
      </button>
    </div>
  </GlassDialog>
</template>
