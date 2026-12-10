<script setup lang="ts">
/**
 * "New tag" chip: tap it, type a name, Enter (or Done on the phone keyboard) creates the tag.
 * Emits the cleaned name (see lib/tags.ts); the parent adds it to the workspace and applies it.
 * Escape or an empty field closes it without creating anything.
 */
import { nextTick, ref } from 'vue'
import { cleanTag } from '@/lib/tags'

const props = defineProps<{ existing: readonly string[]; label?: string }>()
const emit = defineEmits<{ create: [name: string] }>()

const open = ref(false)
const text = ref('')
const inp = ref<HTMLInputElement | null>(null)

async function start() {
  open.value = true
  text.value = ''
  await nextTick()
  inp.value?.focus()
}
function commit(keepOpen: boolean) {
  const name = cleanTag(text.value, props.existing)
  text.value = ''
  if (name) emit('create', name)
  if (!keepOpen || !name) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation() // never submits the surrounding form or dialog
    commit(false)
  } else if (e.key === 'Escape') {
    e.stopPropagation()
    text.value = ''
    open.value = false
  }
}
</script>

<template>
  <span v-if="open" class="tag-new-field">
    <span class="ms text-[14px] text-text3">sell</span>
    <input
      ref="inp"
      v-model="text"
      aria-label="New tag name"
      placeholder="Tag name"
      maxlength="32"
      enterkeyhint="done"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      @keydown="onKey"
      @blur="commit(false)"
    />
  </span>
  <button v-else type="button" class="tag-new" :aria-label="label || 'New tag'" @click="start">
    <span class="ms text-[15px]">add</span>{{ label || 'New tag' }}
  </button>
</template>

<style scoped>
.tag-new,
.tag-new-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  border-radius: 14px;
  font-size: 0.8em;
  font-weight: 550;
}
.tag-new {
  padding: 0 10px 0 6px;
  border: 1px dashed var(--text3);
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.tag-new-field {
  padding: 0 4px 0 8px;
  border: 1px solid var(--accent);
  background: var(--fill);
}
.tag-new-field input {
  width: 9.5em;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font: inherit;
}
/* iPhone zooms the page into fields under 16px */
@media (pointer: coarse) {
  .tag-new-field input {
    font-size: 16px;
  }
}
</style>
