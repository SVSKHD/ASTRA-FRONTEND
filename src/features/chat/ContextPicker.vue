<script setup lang="ts">
/**
 * Choose what Claude may see: projects, tasks and notes from the workspace. Only what's ticked is
 * sent (with the next message, shown as chips), nothing else leaves the browser.
 */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { NT } from '@/features/notes/markdown'
import { useChat, type ContextItem } from './store'

const ui = useUi()
const ws = useWorkspace()
const chat = useChat()
const q = ref('')
const tab = ref<'task' | 'note' | 'project'>('task')
const picked = ref(new Set(chat.context.map((c) => c.key)))

function body(kind: ContextItem['kind'], id: string): string {
  if (kind === 'task') {
    const t = ws.task(id)
    if (!t) return ''
    const lines = [t.desc, t.scheduled ? `Scheduled: ${t.scheduled}${t.time ? ' ' + t.time : ''}` : '', t.done ? 'Status: done' : 'Status: open', t.tags.length ? 'Tags: ' + t.tags.join(', ') : '']
    if (Array.isArray(t.checklist) && t.checklist.length) lines.push('Checklist:\n' + (t.checklist as { t: string; d: boolean }[]).map((c) => `- [${c.d ? 'x' : ' '}] ${c.t}`).join('\n'))
    return lines.filter(Boolean).join('\n')
  }
  if (kind === 'note') {
    const n = ws.notes.find((x) => x.id === id)
    return n ? NT(n).slice(0, 6000) : ''
  }
  const p = ws.project(id)
  if (!p) return ''
  const tasks = p.taskIds.map((x) => ws.task(x)).filter(Boolean).map((t) => `- ${t!.done ? '[done] ' : ''}${t!.title}`)
  const notes = p.noteIds.map((x) => ws.notes.find((n) => n.id === x)?.title).filter(Boolean).map((t) => `- ${t}`)
  return [p.desc, tasks.length ? 'Tasks:\n' + tasks.join('\n') : '', notes.length ? 'Notes:\n' + notes.join('\n') : ''].filter(Boolean).join('\n')
}
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  const src =
    tab.value === 'task'
      ? ws.tasks.map((t) => ({ id: t.id, label: t.title, sub: t.done ? 'Done' : t.scheduled }))
      : tab.value === 'note'
        ? ws.notes.filter((n) => !n.archived).map((n) => ({ id: n.id, label: n.title || 'Untitled note', sub: NT(n).slice(0, 60) }))
        : ws.projects.map((p) => ({ id: p.id, label: p.title, sub: `${p.taskIds.length} tasks · ${p.noteIds.length} notes` }))
  const icon = tab.value === 'task' ? 'task_alt' : tab.value === 'note' ? 'sticky_note_2' : 'folder_special'
  return src.filter((r) => !s || r.label.toLowerCase().includes(s)).slice(0, 200).map((r) => ({ ...r, icon }))
})
const key = (kind: string, id: string) => kind + ':' + id
function toggle(id: string) {
  const k = key(tab.value, id)
  const n = new Set(picked.value)
  if (n.has(k)) n.delete(k)
  else n.add(k)
  picked.value = n
}
function done() {
  const items: ContextItem[] = []
  for (const k of picked.value) {
    const [kind, id] = k.split(':') as [ContextItem['kind'], string]
    const label = kind === 'task' ? ws.task(id)?.title : kind === 'note' ? ws.notes.find((n) => n.id === id)?.title || 'Untitled note' : ws.project(id)?.title
    if (label) items.push({ key: k, kind, id, label, body: body(kind, id) })
  }
  chat.context = items
  ui.close('aiContext')
}
</script>

<template>
  <GlassDialog name="aiContext" label="Share with the AI" icon="link" subtitle="Only what you tick is sent, with your next message" size="M" tall body-class="flex flex-col gap-2.5 px-4 pb-4 pt-3">
    <SegmentedControl
      v-model="tab"
      label="Kind"
      :options="[
        { k: 'task', l: 'Tasks' },
        { k: 'note', l: 'Notes' },
        { k: 'project', l: 'Projects' },
      ]"
    />
    <label class="flex h-10 flex-none items-center gap-2 rounded-xl bg-fill px-3">
      <span class="ms text-[19px] text-text3">search</span>
      <input
        v-model="q"
        type="search"
        autocomplete="off"
        data-1p-ignore
        data-lpignore="true"
        data-form-type="other"
        aria-label="Find"
        :placeholder="tab === 'task' ? 'Search tasks' : tab === 'note' ? 'Search notes' : 'Search projects'"
        class="min-w-0 flex-1 border-0 bg-transparent"
      />
    </label>
    <div v-if="!rows.length" class="px-4 py-10 text-center text-[.9em] text-text3">{{ q ? 'Nothing matches' : 'Nothing here yet' }}</div>
    <ul v-else class="m-0 flex list-none flex-col p-0">
      <li v-for="r in rows" :key="r.id">
        <CheckBox class="pk-row" :model-value="picked.has(key(tab, r.id))" @update:model-value="toggle(r.id)">
          <span class="flex min-w-0 items-center gap-2.5">
            <span class="ms flex-none text-[18px] text-text3">{{ r.icon }}</span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate">{{ r.label }}</span>
              <span v-if="r.sub" class="truncate text-[.76em] text-text3">{{ r.sub }}</span>
            </span>
          </span>
        </CheckBox>
      </li>
    </ul>
    <template #footer="{ close }">
      <span class="text-[.84em] text-text2">{{ picked.size ? picked.size + ' selected' : '' }}</span>
      <div class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" @click="done">Share</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.pk-row {
  display: flex;
  width: 100%;
  min-height: 52px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--sep);
}
@media (pointer: coarse) {
  input {
    font-size: 16px;
  }
}
</style>
