<script setup lang="ts">
import { computed } from 'vue'
import { TABS, useUi } from '@/stores/ui'
const ui = useUi()
const idx = computed(() => Math.max(0, TABS.findIndex((t) => t.id === ui.tab)))
</script>

<template>
  <nav aria-label="Primary" role="tablist" class="glass relative mt-3 flex flex-none gap-1 self-center rounded-[32px] p-1.5">
    <span
      class="absolute left-1.5 top-1.5 h-11 w-[52px] rounded-[22px] bg-accent-soft"
      :style="{
        boxShadow: 'var(--hl), 0 2px 6px color-mix(in oklch, var(--accent) 20%, transparent)',
        transform: `translateX(${idx * 56}px)`,
        transition: 'transform calc(var(--dur) * 1.4) cubic-bezier(.3,1.35,.5,1)',
      }"
    />
    <button
      v-for="(t, i) in TABS"
      :key="t.id"
      role="tab"
      :aria-selected="i === idx"
      :aria-label="t.l"
      :data-tip="t.l"
      class="relative grid h-11 w-[52px] cursor-pointer place-items-center rounded-[22px] border-0 bg-transparent transition-[color] duration-200 active:scale-90"
      :style="{ color: i === idx ? 'var(--accent)' : 'var(--text2)' }"
      @click="ui.setTab(t.id)"
    >
      <span class="ms text-[24px]" :style="{ fontVariationSettings: `'FILL' ${i === idx ? 1 : 'var(--ifill)'}` }">{{ t.i }}</span>
    </button>
  </nav>
</template>
