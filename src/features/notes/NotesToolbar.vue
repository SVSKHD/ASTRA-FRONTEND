<script setup lang="ts">
/** Notes toolbar: search, grid/list, tag filter, new note, import .md. */
import { computed, watchEffect } from 'vue'
import { storeToRefs } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { tabHeader } from '@/components/shell/header'
import { useNotes } from './store'
import { useNotesSelect } from './selection'
import MarkdownImport from './MarkdownImport.vue'

const ui = useUi()
const ws = useWorkspace()
const notes = useNotes()
const { q, tag, layout, showArchived } = storeToRefs(notes)
const sel = useNotesSelect()

watchEffect(() => (tabHeader.notes.title = showArchived.value ? 'Archived' : tag.value ? '#' + tag.value : 'All notes'))

function tagFilter(e: MouseEvent) {
  ui.openMenu(e, [
    { icon: 'select_all', label: 'All notes', check: !tag.value && !showArchived.value, run: () => ((tag.value = null), (showArchived.value = false)) },
    {
      icon: 'inventory_2',
      label: 'Archived notes',
      hint: String(ws.notes.filter((n) => n.archived).length || ''),
      check: showArchived.value,
      run: () => (showArchived.value = !showArchived.value),
    },
    { sep: true },
    ...ws.tags.map((g) => ({ icon: 'sell', label: '#' + g.id, check: tag.value === g.id, run: () => (tag.value = g.id) })),
  ])
}
const tools = computed(() => [
  // phones: one toggle (room for the search box); wider screens: both
  ...(ui.mobile
    ? [layout.value === 'grid' ? { i: 'view_list', l: 'List view', on: false, run: () => (layout.value = 'list') } : { i: 'grid_view', l: 'Grid view', on: false, run: () => (layout.value = 'grid') }]
    : [
        { i: 'grid_view', l: 'Grid view', on: layout.value === 'grid', run: () => (layout.value = 'grid') },
        { i: 'view_list', l: 'List view', on: layout.value === 'list', run: () => (layout.value = 'list') },
      ]),
  { i: 'checklist', l: 'Select notes', on: sel.active, run: () => (sel.active ? sel.exit() : sel.enter()) },
  { i: 'sell', l: 'Filter by tag', on: !!tag.value || showArchived.value, run: tagFilter },
  { i: 'note_add', l: 'New Markdown note', on: false, run: () => notes.newNote() },
  { i: 'upload_file', l: 'Import .md file', on: false, run: () => notes.importMarkdown() },
])
</script>

<template>
  <label class="flex h-9 min-w-0 max-w-[320px] flex-1 items-center gap-2 rounded-xl bg-fill px-2.5">
    <span class="ms text-[19px] text-text3">search</span>
    <input type="search" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" v-model="q" aria-label="Search notes" placeholder="Search notes" class="min-w-0 flex-1 border-0 bg-transparent text-[.9em]" />
    <button v-if="q" aria-label="Clear search" class="grid cursor-pointer place-items-center border-0 bg-transparent p-0 text-text3" @click="q = ''">
      <span class="ms text-[18px]">cancel</span>
    </button>
  </label>
  <div class="flex-1" />
  <div class="flex gap-0.5">
    <button
      v-for="b in tools"
      :key="b.i"
      :aria-label="b.l"
      :data-tip="b.l"
      class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] border-0 hover:!bg-hover"
      :style="{ background: b.on ? 'var(--accent-soft)' : 'transparent', color: b.on ? 'var(--accent)' : 'var(--text2)' }"
      @click="b.run($event)"
    >
      <span class="ms text-[20px]">{{ b.i }}</span>
    </button>
  </div>
  <MarkdownImport />
</template>
