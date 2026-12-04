<script setup lang="ts">
/** Hidden file input behind "Import .md file" (prototype shell, template line 66). */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useNotes } from './store'

const notes = useNotes()
const el = ref<HTMLInputElement | null>(null)
onMounted(() => (notes.importEl = el.value))
onBeforeUnmount(() => {
  if (notes.importEl === el.value) notes.importEl = null
})
function onChange(e: Event) {
  const t = e.target as HTMLInputElement
  const f = t.files?.[0]
  if (!f) return
  notes.importFile(f)
  t.value = ''
}
</script>

<template>
  <input ref="el" type="file" accept=".md,.markdown,text/markdown,text/plain" aria-label="Import Markdown file" style="display: none" @change="onChange" />
</template>
