<script setup lang="ts">
/** An artifact inside a message: kind, title, size; "being written" while it streams. Opens the workspace. */
import { computed } from 'vue'
import type { DetectedArtifact } from './render'

const props = defineProps<{ a: DetectedArtifact }>()
const emit = defineEmits<{ open: [] }>()
const ICON: Record<string, string> = {
  html: 'web', svg: 'image', mermaid: 'account_tree', vue: 'widgets', react: 'widgets', code: 'code', json: 'data_object',
  table: 'table', markdown: 'article', chart: 'monitoring', document: 'description',
}
const kindLabel = computed(() => ({ html: 'Web page', svg: 'SVG', mermaid: 'Diagram', vue: 'Vue component', react: 'React component', code: 'Code', json: 'JSON', table: 'Table', markdown: 'Document', chart: 'Chart', document: 'Document' })[props.a.kind] ?? 'Artifact')
</script>

<template>
  <button class="ac" :class="{ live: !a.complete }" :aria-label="`${kindLabel}: ${a.title}. ${a.complete ? 'Open' : 'Being written'}`" @click="emit('open')">
    <span class="ic"><span class="ms text-[20px]">{{ ICON[a.kind] || 'draft' }}</span></span>
    <span class="flex min-w-0 flex-1 flex-col text-left">
      <span class="truncate font-[650]">{{ a.title }}</span>
      <span class="text-[.78em] text-text3">{{ kindLabel }} · {{ a.lines }} line{{ a.lines === 1 ? '' : 's' }}<template v-if="!a.complete"> · being written…</template></span>
    </span>
    <span class="ms text-[20px] text-text3">{{ a.complete ? 'open_in_full' : 'more_horiz' }}</span>
  </button>
</template>

<style scoped>
.ac {
  display: flex;
  width: 100%;
  max-width: 460px;
  align-items: center;
  gap: 10px;
  margin: 0.5em 0;
  padding: 10px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: var(--glass-strong);
  color: inherit;
  font-size: 0.9em;
  cursor: pointer;
  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s;
}
.ac:hover {
  border-color: color-mix(in oklch, var(--accent) 45%, var(--sep));
}
.ic {
  display: grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--accent);
}
.ac.live .ic {
  animation: pulse 1.6s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.55;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ac.live .ic {
    animation: none;
  }
}
</style>
