<script setup lang="ts">
/** Switch used in the theme designer; `offBg` lets switches on a filled card use the glass track. */
withDefaults(defineProps<{ on: boolean; label: string; offBg?: string }>(), { offBg: 'var(--fill)' })
defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    role="switch"
    :aria-checked="on"
    :aria-label="label"
    class="h-[26px] w-[42px] flex-none cursor-pointer rounded-[13px] border-0 p-0.5 transition-[background] duration-200"
    :style="{ background: on ? 'var(--accent)' : offBg }"
    @click="$emit('toggle')"
  >
    <span
      class="block h-[22px] w-[22px] rounded-full bg-white"
      :style="{ boxShadow: 'var(--sh-sm)', transform: `translateX(${on ? 16 : 0}px)`, transition: 'transform var(--dur)' }"
    />
  </button>
</template>
