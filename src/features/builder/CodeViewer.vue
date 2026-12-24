<script setup lang="ts">
/**
 * Read-only source view with the notes' tiny highlighter (hlc: HTML-escaped first). Generated
 * code is data: it is displayed, never evaluated, imported or run. Focusable so the keyboard can
 * scroll it.
 */
import { computed } from 'vue'
import { hlc } from '@/features/notes/markdown'

const props = defineProps<{ code: string; label: string; maxHeight?: string }>()
const lines = computed(() => props.code.replace(/\n$/, '').split('\n').length)
const html = computed(() => hlc(props.code))
</script>

<template>
  <div class="flex min-w-0 overflow-auto rounded-r2 bg-fill font-mono text-[.74em] leading-[1.55] [scrollbar-width:thin]" :style="{ maxHeight: maxHeight ?? '360px' }" tabindex="0" role="region" :aria-label="label" data-sheet-nodrag data-no-writing data-test="code">
    <pre class="m-0 flex-none select-none border-r border-sep px-2 py-2.5 text-right text-text3" aria-hidden="true">{{ Array.from({ length: lines }, (_, i) => i + 1).join('\n') }}</pre>
    <!-- eslint-disable-next-line vue/no-v-html -- hlc escapes the source before adding colour spans -->
    <pre class="m-0 min-w-0 flex-1 px-3 py-2.5"><code v-html="html" /></pre>
  </div>
</template>
