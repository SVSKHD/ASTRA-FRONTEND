<script setup lang="ts">
/** One theme-designer slider row: icon, label + range, value readout. */
defineProps<{ icon: string; label: string; min: number; max: number; step: number; value: number; disp: string }>()
const emit = defineEmits<{ set: [v: number] }>()
</script>

<template>
  <label class="grid grid-cols-[22px_1fr_54px] items-center gap-2.5">
    <span class="ms text-[19px] text-text2">{{ icon }}</span>
    <span class="flex flex-col gap-1">
      <span class="text-[.82em]">{{ label }}</span>
      <input
        type="range"
        :min="min"
        :max="max"
        :step="step"
        :value="value"
        :aria-label="label"
        class="w-full"
        style="accent-color: var(--accent)"
        @input="emit('set', +($event.target as HTMLInputElement).value)"
      />
    </span>
    <span class="text-right text-[.78em] tabular-nums text-text2">{{ disp }}</span>
  </label>
</template>
