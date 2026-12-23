<script setup lang="ts" generic="K extends string">
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
/**
 * The prototype's compact pane switcher (`seg()` rendered as 30px pills in a
 * 2px fill track). `btnClass` carries the per-use padding and font size.
 */
defineProps<{ options: { k: K; l: string }[]; btnClass?: string; trackClass?: string; label?: string }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div v-roving role="tablist" :aria-label="label" class="flex rounded-[10px] bg-fill p-0.5 has-liquid relative" :class="trackClass">
    <LiquidIndicator />
    <button
      v-for="o in options"
      :key="o.k"
      role="tab"
      :aria-selected="model === o.k"
      class="h-[30px] cursor-pointer whitespace-nowrap rounded-lg border-0 font-[550]"
      :class="btnClass ?? 'px-3.5 text-[.82em]'"
      :style="{
        color: model === o.k ? 'var(--text)' : 'var(--text2)',
      }"
      @click="model = o.k"
    >
      {{ o.l }}
    </button>
  </div>
</template>
