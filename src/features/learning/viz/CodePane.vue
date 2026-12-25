<script setup lang="ts">
/** The program, with the line running now highlighted. Clicking a line jumps to the next step that runs it (code → picture). */
import { computed } from 'vue'

const props = defineProps<{ code: string; line: number | null; label?: string; clickable?: boolean }>()
const emit = defineEmits<{ line: [n: number] }>()
const rows = computed(() => props.code.split('\n'))
</script>

<template>
  <ol class="code" :aria-label="label || 'Code'" data-no-writing>
    <li v-for="(r, i) in rows" :key="i" :class="{ on: line === i + 1 }" :aria-current="line === i + 1 ? 'step' : undefined">
      <button v-if="clickable" type="button" class="ln" :aria-label="`Go to line ${i + 1}`" @click="emit('line', i + 1)">{{ i + 1 }}</button>
      <span v-else class="ln">{{ i + 1 }}</span>
      <code>{{ r || ' ' }}</code>
    </li>
  </ol>
</template>

<style scoped>
.code {
  margin: 0;
  padding: 6px 0;
  overflow-x: auto;
  list-style: none;
  border-radius: var(--r3);
  background: color-mix(in srgb, var(--text) 6%, transparent);
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.8em;
  line-height: 1.65;
}
li {
  display: flex;
  gap: 10px;
  padding: 0 10px 0 0;
  white-space: pre;
  transition: background-color 160ms;
}
li.on {
  background: var(--accent-soft);
  box-shadow: inset 3px 0 0 var(--accent);
}
.ln {
  width: 2.6em;
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text3);
  font: inherit;
  text-align: right;
  cursor: default;
}
button.ln {
  cursor: pointer;
}
button.ln:hover {
  color: var(--accent);
}
@media (prefers-reduced-motion: reduce) {
  li {
    transition: none;
  }
}
</style>
