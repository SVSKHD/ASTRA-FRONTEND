<script setup lang="ts" generic="K extends string | number">
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
/** Pill segmented control. The selected segment gets the light glass knob. */
defineProps<{ options: { k: K; l?: string; i?: string; tip?: string }[]; label?: string; small?: boolean }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div v-roving role="radiogroup" :aria-label="label" class="flex gap-0.5 rounded-xl bg-fill p-0.5 has-liquid relative">
    <LiquidIndicator />
    <button
      v-for="o in options"
      :key="String(o.k)"
      role="radio"
      :aria-checked="model === o.k"
      :aria-label="o.l || o.tip"
      :data-tip="o.tip"
      class="flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border-0 font-semibold transition-[color] duration-200"
      :class="small ? 'h-7 px-2.5 text-[.78em]' : 'h-8 px-3 text-[.84em]'"
      :style="{
        color: model === o.k ? 'var(--text)' : 'var(--text2)',
      }"
      @click="model = o.k"
    >
      <span v-if="o.i" class="ms text-[18px]">{{ o.i }}</span>
      <span v-if="o.l">{{ o.l }}</span>
    </button>
  </div>
</template>
