<script setup lang="ts">
/**
 * Consolidate a task's notes into one Markdown note (Bubbles). The originals stay
 * unchanged; saving makes a new note, or replaces a stale consolidated note
 * (`replaceId`) while keeping its old version.
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useNotes } from './store'
import MarkdownPreview from './MarkdownPreview.vue'

const props = defineProps<{ taskId?: string; replaceId?: string | null }>()
const ui = useUi()
const ws = useWorkspace()
const notes = useNotes()

const task = computed(() => ws.task(props.taskId))
const ids = notes.mergeSources(task.value).map((n) => n.id)
const srcs = computed(() => ids.map((i) => ws.note(i)).filter((n) => !!n))
const titleOf = () => (task.value ? task.value.title : 'Notes') + ' · consolidated'

const v = ref(0)
const md = ref(notes.consolidate(srcs.value, titleOf(), 0))
const view = ref<'preview' | 'edit'>('preview')
const attach = ref(true)
const rid = ref<string | null>(props.replaceId || null)
const busy = ref(true)
let timer = setTimeout(() => (busy.value = false), 800)
onBeforeUnmount(() => clearTimeout(timer))

function regen() {
  v.value++
  md.value = notes.consolidate(srcs.value, titleOf(), v.value)
  busy.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (busy.value = false), 700)
}
function save() {
  notes.saveMerge({ taskId: props.taskId || '', ids, md: md.value, attach: attach.value, replaceId: rid.value })
}
function saveNew() {
  rid.value = null
  save()
}
const views = [
  { k: 'preview' as const, l: 'Preview' },
  { k: 'edit' as const, l: 'Edit' },
]
</script>

<template>
  <GlassDialog name="merge" label="Consolidate notes" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-4 pr-3 pt-3.5">
        <BubblesMascot :size="46" :state="busy ? 'analyzing' : 'happy'" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Consolidate notes</span>
          <span class="truncate text-[.74em] text-text3">{{ v % 2 ? 'Concise checklist' : 'Detailed sections' }} · the original notes stay unchanged</span>
        </div>
        <div class="flex max-w-full flex-none overflow-x-auto rounded-[10px] bg-fill p-0.5 [scrollbar-width:none]">
          <button
            v-for="o in views"
            :key="o.k"
            class="h-[30px] flex-none cursor-pointer whitespace-nowrap rounded-lg border-0 px-[11px] text-[.8em] font-[550]"
            :style="{
              background: view === o.k ? 'var(--glass-strong)' : 'transparent',
              boxShadow: view === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
              color: view === o.k ? 'var(--text)' : 'var(--text2)',
            }"
            @click="view = o.k"
          >
            {{ o.l }}
          </button>
        </div>
        <button aria-label="Regenerate" data-tip="Regenerate" class="tool-btn" @click="regen">
          <span class="ms text-[19px]">refresh</span>
        </button>
        <button aria-label="Copy Markdown" data-tip="Copy Markdown" class="tool-btn" @click="notes.copyText(md, 'Markdown copied')">
          <span class="ms text-[19px]">content_copy</span>
        </button>
        <button
          aria-label="Close"
          data-tip="Close"
          class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2 hover:bg-hover"
          @click="close"
        >
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <ScrollArea content-class="px-[22px] pb-6 pt-4">
      <div v-if="busy" class="px-2.5 py-[50px] text-center text-text2">Reading the attached notes, removing repeats and looking for conflicts…</div>
      <MarkdownPreview v-if="view === 'preview'" v-model:src="md" editable class="leading-[1.6] [overflow-wrap:anywhere]" />
      <textarea
        v-else
        v-model="md"
        aria-label="Consolidated Markdown"
        spellcheck="false"
        class="merge-src min-h-[420px] w-full resize-none rounded-r3 border border-sep bg-fill px-3.5 py-3 text-[.84em] leading-[1.6]"
      />
    </ScrollArea>

    <div class="flex flex-none flex-wrap items-center gap-2 border-t border-sep px-4 pb-4 pt-3">
      <span class="text-[.76em] text-text3">Sources</span>
      <button
        v-for="s in srcs"
        :key="s!.id"
        class="h-6 cursor-pointer rounded-xl border-0 bg-fill px-[9px] text-[.76em]"
        @click="notes.openNote(s!.id)"
      >
        {{ s!.title || 'Untitled' }}
      </button>
      <span class="flex-1" />
      <button v-if="!rid" class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent text-[.84em]" @click="attach = !attach">
        <span class="ms text-[19px] text-accent">{{ attach ? 'check_box' : 'check_box_outline_blank' }}</span>Attach to the task
      </button>
      <button v-else class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="saveNew">
        Save as new instead
      </button>
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="save">
        {{ rid ? 'Replace (keeps old version)' : 'Save as new note' }}
      </button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.tool-btn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.tool-btn:hover {
  background: var(--hover);
}
.merge-src {
  field-sizing: content;
  font-family: 'Geist Mono', monospace;
}
</style>
