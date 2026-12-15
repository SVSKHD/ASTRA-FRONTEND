<script setup lang="ts">
/** Add existing tasks or notes to a project: search, tick several, Add. */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { fmtStamp, relDate } from '@/lib/date'
import { useProjects } from './store'

const props = defineProps<{ id: string; k: 'task' | 'note' }>()
const ui = useUi()
const ws = useWorkspace()
const pr = useProjects()

const q = ref('')
const picked = ref<string[]>([])
const p = computed(() => ws.project(props.id))
const rows = computed(() => {
  const have = new Set(props.k === 'task' ? p.value?.taskIds : p.value?.noteIds)
  const s = q.value.trim().toLowerCase()
  if (props.k === 'task')
    return ws.tasks
      .filter((t) => !have.has(t.id) && (!s || t.title.toLowerCase().includes(s) || t.tags.some((g) => g.toLowerCase().includes(s))))
      .sort((a, b) => Number(a.done) - Number(b.done) || b.created.localeCompare(a.created))
      .slice(0, 200)
      .map((t) => ({ id: t.id, title: t.title, sub: (t.done ? 'Done · ' : '') + relDate(t.scheduled) + (t.tags.length ? ' · #' + t.tags.join(' #') : ''), icon: t.done ? 'check_circle' : 'radio_button_unchecked' }))
  return ws.notes
    .filter((n) => !have.has(n.id) && (!s || (n.title || '').toLowerCase().includes(s)))
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, 200)
    .map((n) => ({ id: n.id, title: n.title || 'Untitled note', sub: ((n.kind ?? 'md') === 'md' ? 'Markdown · ' : '') + 'Edited ' + fmtStamp(n.updated), icon: (n.kind ?? 'md') === 'md' ? 'markdown' : 'sticky_note_2' }))
})
const toggle = (id: string) => (picked.value = picked.value.includes(id) ? picked.value.filter((x) => x !== id) : [...picked.value, id])
function add() {
  if (!picked.value.length) return
  pr.attach(props.id, props.k, picked.value)
  ui.toast(`Added ${picked.value.length} ${props.k === 'task' ? 'task' : 'note'}${picked.value.length === 1 ? '' : 's'} to ${p.value?.title ?? 'the project'}`, 'folder_special')
  ui.close('projPick')
}
</script>

<template>
  <GlassDialog name="projPick" :label="k === 'task' ? 'Add tasks' : 'Add notes'" :icon="k === 'task' ? 'add_task' : 'note_add'" :subtitle="p?.title" size="M" tall body-class="flex flex-col gap-2.5 px-4 pb-4 pt-3">
    <label class="flex h-10 flex-none items-center gap-2 rounded-xl bg-fill px-3">
      <span class="ms text-[19px] text-text3">search</span>
      <input
        v-model="q"
        type="search"
        autocomplete="off"
        data-1p-ignore
        data-lpignore="true"
        data-form-type="other"
        :aria-label="k === 'task' ? 'Search tasks' : 'Search notes'"
        :placeholder="k === 'task' ? 'Search tasks or #tags' : 'Search notes'"
        class="min-w-0 flex-1 border-0 bg-transparent"
      />
    </label>
    <div v-if="!rows.length" class="px-4 py-10 text-center text-[.9em] text-text3">{{ q ? 'Nothing matches' : k === 'task' ? 'Every task is already in this project' : 'Every note is already in this project' }}</div>
    <ul v-else class="m-0 flex list-none flex-col p-0">
      <li v-for="r in rows" :key="r.id">
        <button class="pk-row" role="checkbox" :aria-checked="picked.includes(r.id)" @click="toggle(r.id)">
          <span class="pk-box" :class="{ on: picked.includes(r.id) }"><span v-if="picked.includes(r.id)" class="ms text-[15px]">check</span></span>
          <span class="ms flex-none text-[18px] text-text3">{{ r.icon }}</span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate">{{ r.title }}</span>
            <span class="truncate text-[.76em] text-text3">{{ r.sub }}</span>
          </span>
        </button>
      </li>
    </ul>
    <template #footer="{ close }">
      <span class="text-[.84em] text-text2">{{ picked.length ? picked.length + ' selected' : '' }}</span>
      <div class="flex gap-2">
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="close">Cancel</button>
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-5 font-[650] text-on-accent disabled:opacity-45" :disabled="!picked.length" @click="add">Add</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.pk-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 6px 8px;
  border: 0;
  border-bottom: 1px solid var(--sep);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.pk-box {
  width: 20px;
  height: 20px;
  flex: none;
  display: grid;
  place-items: center;
  border: 1.5px solid var(--text3);
  border-radius: 6px;
  color: var(--on-accent, #fff);
}
.pk-box.on {
  border-color: var(--accent);
  background: var(--accent);
}
@media (pointer: coarse) {
  input {
    font-size: 16px;
  }
}
</style>
