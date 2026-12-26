<script setup lang="ts">
/**
 * The frame every in-place editor sits in: Save and Cancel, Esc cancels, Ctrl/Cmd+Enter saves,
 * the first field takes focus, and unsaved typing is reported so leaving the page asks first.
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useProfile } from './store'

const props = withDefaults(defineProps<{ editKey: string; dirty: boolean; error?: string; label: string; compact?: boolean }>(), { error: '', compact: false })
const emit = defineEmits<{ save: []; cancel: [] }>()
const store = useProfile()
const root = ref<HTMLElement | null>(null)
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

watch(() => props.dirty, (d) => store.editor(props.editKey, d), { immediate: true })
onMounted(async () => {
  await nextTick()
  const f = root.value?.querySelector<HTMLElement>('input:not([type=file]), textarea, [contenteditable], button[data-first]')
  f?.focus({ preventScroll: true })
  if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) f.select?.()
})
onBeforeUnmount(() => store.editor(props.editKey, null))

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('cancel')
  } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    e.stopPropagation()
    if (!props.error) emit('save')
  }
}
</script>

<template>
  <div
    ref="root"
    role="group"
    :aria-label="label"
    class="pf-edit-frame flex min-w-0 flex-col gap-2.5 rounded-r2 p-2.5"
    data-sheet-nodrag
    @keydown="onKey"
    @dblclick.stop
  >
    <slot />
    <p v-if="error" role="alert" class="m-0 flex items-center gap-1.5 text-[.82em] font-[560] text-bad">
      <span class="ms text-[16px]" aria-hidden="true">error</span>{{ error }}
    </p>
    <div class="flex flex-wrap items-center justify-end gap-2" :class="compact ? '' : 'pt-0.5'">
      <span class="mr-auto hidden text-[.74em] text-text3 sm:inline">{{ mac ? '⌘' : 'Ctrl' }} + Enter to save, Esc to cancel</span>
      <button type="button" class="btn btn-quiet" @click="emit('cancel')">Cancel</button>
      <button type="button" class="btn btn-primary" :disabled="!!error" @click="emit('save')">Save</button>
    </div>
  </div>
</template>

<style scoped>
.pf-edit-frame {
  background: var(--glass-strong);
  box-shadow:
    0 0 0 1.5px var(--accent),
    0 12px 32px -12px rgb(0 0 0 / 0.28);
  animation: pfEditIn 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes pfEditIn {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.99);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pf-edit-frame {
    animation: none;
  }
}
</style>
