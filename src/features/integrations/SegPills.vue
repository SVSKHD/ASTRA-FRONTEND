<script setup lang="ts" generic="K extends string">
/**
 * The prototype's compact pane switcher (`seg()` rendered as 30px pills in a
 * 2px fill track). `btnClass` carries the per-use padding and font size.
 */
defineProps<{ options: { k: K; l: string }[]; btnClass?: string; trackClass?: string; label?: string }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div role="tablist" :aria-label="label" class="flex rounded-[10px] bg-fill p-0.5" :class="trackClass">
    <button
      v-for="o in options"
      :key="o.k"
      role="tab"
      :aria-selected="model === o.k"
      class="h-[30px] cursor-pointer whitespace-nowrap rounded-lg border-0 font-[550]"
      :class="btnClass ?? 'px-3.5 text-[.82em]'"
      :style="{
        background: model === o.k ? 'var(--glass-strong)' : 'transparent',
        boxShadow: model === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
        color: model === o.k ? 'var(--text)' : 'var(--text2)',
      }"
      @click="model = o.k"
    >
      {{ o.l }}
    </button>
  </div>
</template>
