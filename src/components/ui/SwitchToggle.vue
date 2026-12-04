<script setup lang="ts">
defineProps<{ label: string; disabled?: boolean }>()
const on = defineModel<boolean>({ required: true })
</script>

<template>
  <button
    role="switch"
    :aria-checked="on"
    :aria-label="label"
    :disabled="disabled"
    class="h-[26px] w-[42px] flex-none cursor-pointer rounded-[13px] border-0 p-0.5 transition-[background] duration-200 disabled:opacity-50"
    :style="{ background: on ? 'var(--accent)' : 'var(--fill)' }"
    @click="on = !on"
  >
    <span
      class="block h-[22px] w-[22px] rounded-full bg-white shadow-sm"
      :style="{ transform: `translateX(${on ? 16 : 0}px)`, transition: 'transform var(--dur)' }"
    />
  </button>
</template>
