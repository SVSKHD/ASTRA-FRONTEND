<script setup lang="ts">
/** Projects toolbar (Timeline tab): search, which projects to show, new project. */
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useProjects } from './store'

const ui = useUi()
const pr = useProjects()
const SHOW = [
  { k: 'open' as const, l: 'Active and paused', i: 'folder_open' },
  { k: 'all' as const, l: 'All projects', i: 'folder_copy' },
  { k: 'done' as const, l: 'Done', i: 'check_circle' },
]
function showMenu(e: MouseEvent) {
  ui.openMenu(e, SHOW.map((o) => ({ icon: o.i, label: o.l, check: pr.show === o.k, run: () => (pr.show = o.k) })))
}
const tools = computed(() => [
  { i: 'filter_list', l: 'Show', on: pr.show !== 'open', run: showMenu },
  { i: 'create_new_folder', l: 'New project', on: false, run: () => pr.open(pr.create()) },
])
</script>

<template>
  <label class="flex h-9 min-w-[96px] max-w-[280px] flex-1 items-center gap-2 rounded-xl bg-fill px-2.5">
    <span class="ms text-[19px] text-text3">search</span>
    <input
      v-model="pr.q"
      type="search"
      autocomplete="off"
      data-1p-ignore
      data-lpignore="true"
      data-form-type="other"
      aria-label="Search projects"
      placeholder="Search projects"
      class="min-w-0 flex-1 border-0 bg-transparent text-[.9em]"
    />
  </label>
  <div class="flex-1" />
  <div class="flex flex-none gap-0.5">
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
</template>
