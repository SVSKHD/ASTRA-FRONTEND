<script setup lang="ts">
/**
 * Rendered Markdown (prototype mdRef / mdPaint / mdClick). The HTML is painted
 * with innerHTML only when the source changes. Clicks on a code block's Copy
 * button copy that block; when `editable`, clicking a task-list checkbox
 * toggles it in the source and emits `update:src`.
 */
import { onMounted, ref, watch } from 'vue'
import { useUi } from '@/stores/ui'
import { paintMarkdown, toggleChecklistItem } from './markdown'

const props = defineProps<{ src: string; editable?: boolean }>()
const emit = defineEmits<{ 'update:src': [v: string] }>()
const ui = useUi()
const el = ref<HTMLElement | null>(null)
let codes: string[] = []
let painted: string | null = null

function paint() {
  if (!el.value || painted === props.src) return
  codes = paintMarkdown(el.value, props.src)
  painted = props.src
}
onMounted(paint)
watch(() => props.src, paint)

function onClick(e: MouseEvent) {
  const t = e.target as HTMLElement | null
  const b = t?.closest?.('[data-copy]') as HTMLElement | null
  if (b) {
    const c = codes[+(b.dataset.copy || 0)]
    try {
      void navigator.clipboard.writeText(c)
    } catch {
      /* clipboard blocked */
    }
    ui.toast('Code block copied', 'content_copy')
    return
  }
  if (!props.editable || !el.value) return
  const li = t?.closest?.('li') as HTMLLIElement | null
  if (!li || !el.value.contains(li) || !li.style.listStyle.includes('none')) return
  if ((t as HTMLElement).closest('a')) return
  const all = Array.from(el.value.querySelectorAll('li')).filter((x) => x.style.listStyle.includes('none'))
  const next = toggleChecklistItem(props.src, all.indexOf(li))
  if (next != null) emit('update:src', next)
}
</script>

<template>
  <div ref="el" :class="{ 'md-ck': editable }" @click="onClick" />
</template>

<style scoped>
/* Tailwind's preflight removes list markers; the rendered Markdown keeps the browser's. */
div :deep(ul),
div :deep(ol) {
  list-style: revert;
}
.md-ck :deep(li[style*='list-style:none'] > span:first-child) {
  cursor: pointer;
}
</style>
