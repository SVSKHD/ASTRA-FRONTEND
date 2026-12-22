<script setup lang="ts">
/**
 * The app's checkbox: the rounded-square box of the selection mode (TodoRow), never the
 * browser's. The whole row (box + label) toggles; Space and Enter work as on any button.
 * Give it visible text in the slot, or an aria `label` when the text is elsewhere.
 */
const props = withDefaults(defineProps<{ modelValue: boolean; label?: string; disabled?: boolean }>(), { disabled: false })
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const toggle = () => !props.disabled && emit('update:modelValue', !props.modelValue)
</script>

<template>
  <button type="button" role="checkbox" class="cbx" :aria-checked="modelValue" :aria-label="label" :disabled="disabled" @click="toggle">
    <span aria-hidden="true" class="box" :class="{ on: modelValue }">
      <span v-if="modelValue" class="ms text-[16px]" style="font-weight: 700">check</span>
    </span>
    <span v-if="$slots.default" class="min-w-0 flex-1 text-left"><slot /></span>
  </button>
</template>

<style scoped>
.cbx {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
}
.cbx:disabled {
  cursor: default;
  opacity: 0.45;
}
.box {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border: 1.6px solid var(--text3);
  border-radius: 7px;
  color: var(--on-accent);
  transition:
    background 0.18s,
    border-color 0.18s,
    transform 0.4s var(--ease-spring, ease);
}
.box.on {
  border-color: var(--accent);
  background: var(--accent);
  transform: scale(1.06);
}
@media (prefers-reduced-motion: reduce) {
  .box {
    transition: none;
  }
}
</style>
