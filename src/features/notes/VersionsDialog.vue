<script setup lang="ts">
/** Version history of a note: pick a version, preview it, restore it (current is kept). */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { nowStamp } from '@/lib/date'
import { stripHtml } from '@/lib/util'
import { mdPlain } from './markdown'
import { fDT } from './store'
import MarkdownPreview from './MarkdownPreview.vue'

const props = defineProps<{ id?: string }>()
const ui = useUi()
const ws = useWorkspace()
const sel = ref(0)

const n = computed(() => ws.note(props.id))
const md = computed(() => n.value?.kind === 'md')
const cur = computed(() => (n.value ? (md.value ? n.value.md || '' : n.value.body) : ''))
const list = computed(() => (n.value ? [{ at: n.value.updated, v: cur.value, cur: true }, ...(n.value.versions || []).map((v) => ({ ...v, cur: false }))] : []))
const picked = computed(() => list.value[Math.min(sel.value, list.value.length - 1)])
const items = computed(() =>
  list.value.map((v, i) => ({ key: i, l: v.cur ? 'Current' : fDT(v.at), sub: (md.value ? mdPlain(v.v) : stripHtml(v.v)).slice(0, 70) })),
)

function restore() {
  const x = n.value
  const p = picked.value
  if (!x || !p || p.cur) return
  const now = nowStamp()
  const c = cur.value
  ws.updNote(x.id, (y) => ({ [md.value ? 'md' : 'body']: p.v, updated: now, versions: [{ at: now, v: c }, ...(y.versions || [])] }))
  sel.value = 0
  ws.addLog('note_edited', x.title, { k: 'note', id: x.id }, 'Restored version from ' + fDT(p.at))
  ui.toast('Version restored · current kept in history', 'history')
}
</script>

<template>
  <GlassDialog name="ver" label="Version history" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-4 pr-3 pt-3.5">
        <span class="ms text-[22px] text-accent">history</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Version history</span>
          <span class="truncate text-[.74em] text-text3">{{ n?.title || 'Untitled' }}</span>
        </div>
        <button
          v-if="picked && !picked.cur"
          class="h-[34px] cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent"
          @click="restore"
        >
          Restore this version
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
    <div class="grid min-h-0 flex-1" style="grid-template-columns: minmax(0, 220px) minmax(0, 1fr)">
      <div class="overflow-y-auto border-r border-sep p-2 [scrollbar-width:none]">
        <button
          v-for="v in items"
          :key="v.key"
          class="flex w-full cursor-pointer flex-col gap-0.5 rounded-[10px] border-0 px-2.5 py-[9px] text-left"
          :style="{ background: v.key === sel ? 'var(--accent-soft)' : 'transparent' }"
          @click="sel = v.key"
        >
          <span class="text-[.84em] font-semibold">{{ v.l }}</span>
          <span class="max-w-full truncate text-[.72em] text-text3">{{ v.sub }}</span>
        </button>
      </div>
      <ScrollArea content-class="px-5 pb-5 pt-3.5">
        <MarkdownPreview v-if="md" :src="picked?.v || ''" class="leading-[1.6] [overflow-wrap:anywhere]" />
        <div v-else class="whitespace-pre-wrap leading-[1.6]">{{ stripHtml(picked?.v) }}</div>
      </ScrollArea>
    </div>
  </GlassDialog>
</template>
