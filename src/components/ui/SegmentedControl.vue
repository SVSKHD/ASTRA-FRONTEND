<script setup lang="ts" generic="K extends string | number">
/** Pill segmented control. The selected segment gets the light glass knob. */
defineProps<{ options: { k: K; l?: string; i?: string; tip?: string }[]; label?: string; small?: boolean }>()
const model = defineModel<K>({ required: true })
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="flex gap-0.5 rounded-xl bg-fill p-0.5">
    <button
      v-for="o in options"
      :key="String(o.k)"
      role="radio"
      :aria-checked="model === o.k"
      :aria-label="o.l || o.tip"
      :data-tip="o.tip"
      class="flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border-0 font-semibold transition-[background,color] duration-150"
      :class="small ? 'h-7 px-2.5 text-[.78em]' : 'h-8 px-3 text-[.84em]'"
      :style="{
        background: model === o.k ? 'var(--glass-strong)' : 'transparent',
        boxShadow: model === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
        color: model === o.k ? 'var(--text)' : 'var(--text2)',
      }"
      @click="model = o.k"
    >
      <span v-if="o.i" class="ms text-[18px]">{{ o.i }}</span>
      <span v-if="o.l">{{ o.l }}</span>
    </button>
  </div>
</template>
