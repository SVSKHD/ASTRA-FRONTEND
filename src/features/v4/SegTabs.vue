<script setup lang="ts" generic="K extends string">
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
/** The prototype's compact segmented tabs (30px segments, 9px radius) used in Gmail Intelligence. */
defineProps<{ options: { k: K; l: string }[]; label?: string }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div v-roving role="tablist" :aria-label="label" class="flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-fill p-[3px] has-liquid relative [scrollbar-width:none]">
    <LiquidIndicator />
    <button
      v-for="o in options"
      :key="o.k"
      role="tab"
      :aria-selected="model === o.k"
      class="h-[30px] flex-none cursor-pointer whitespace-nowrap rounded-[9px] border-0 px-3 text-[.82em] font-semibold"
      :style="{
        color: model === o.k ? 'var(--text)' : 'var(--text2)',
      }"
      @click="model = o.k"
    >
      {{ o.l }}
    </button>
  </div>
</template>
