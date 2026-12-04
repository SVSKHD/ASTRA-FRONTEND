<script setup lang="ts" generic="K extends string">
/** The prototype's compact segmented tabs (30px segments, 9px radius) used in Gmail Intelligence. */
defineProps<{ options: { k: K; l: string }[]; label?: string }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div role="tablist" :aria-label="label" class="flex gap-0.5 rounded-xl bg-fill p-[3px]">
    <button
      v-for="o in options"
      :key="o.k"
      role="tab"
      :aria-selected="model === o.k"
      class="h-[30px] cursor-pointer whitespace-nowrap rounded-[9px] border-0 px-3 text-[.82em] font-semibold"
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
