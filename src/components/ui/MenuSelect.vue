<script setup lang="ts">
/**
 * Pick one value from a list: the app's own menu (AppMenu) with a check on the current choice,
 * never the browser's <select>. Options can be grouped (a heading per group) and disabled with
 * a reason shown beside them.
 *
 * variant "field": a form row the size of .field. variant "chip": compact, for toolbars and
 * headers (the .chip size).
 */
import { computed } from 'vue'
import { useUi, type MenuItem } from '@/stores/ui'

export interface SelectOption {
  value: string
  label: string
  icon?: string
  group?: string
  disabled?: boolean
  /** short text at the right of the option (e.g. why it is disabled) */
  hint?: string
}
const props = withDefaults(
  defineProps<{ modelValue: string | null; options: SelectOption[]; label: string; placeholder?: string; variant?: 'field' | 'chip'; disabled?: boolean }>(),
  { placeholder: 'Choose…', variant: 'field', disabled: false },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const ui = useUi()
const current = computed(() => props.options.find((o) => o.value === props.modelValue) ?? null)

function open(e: MouseEvent) {
  if (props.disabled) return
  const items: MenuItem[] = []
  let group: string | undefined
  for (const o of props.options) {
    if (o.group !== undefined && o.group !== group) {
      if (items.length) items.push({ sep: true })
      items.push({ head: o.group })
      group = o.group
    }
    items.push({ icon: o.icon, label: o.label, hint: o.hint, disabled: o.disabled, check: o.value === props.modelValue, run: () => emit('update:modelValue', o.value) })
  }
  ui.openMenu(e, items)
}
</script>

<template>
  <button
    type="button"
    class="msel"
    :class="variant === 'chip' ? 'chip msel-chip' : 'field msel-field'"
    aria-haspopup="menu"
    :aria-label="`${label}: ${current?.label ?? placeholder}`"
    :disabled="disabled"
    @click="open"
  >
    <slot name="lead" :option="current"><span v-if="current?.icon" class="ms text-[17px]">{{ current.icon }}</span></slot>
    <span class="min-w-0 flex-1 truncate text-left" :class="{ 'text-text3': !current }">{{ current?.label ?? placeholder }}</span>
    <span class="ms text-[18px] text-text3">expand_more</span>
  </button>
</template>

<style scoped>
.msel {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: var(--text);
  text-align: left;
}
.msel:disabled {
  cursor: default;
  opacity: 0.5;
}
.msel-field:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--sep));
}
.msel-chip {
  max-width: 100%;
  padding-right: 6px;
  color: var(--text);
}
</style>
