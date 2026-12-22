<script setup lang="ts">
import { computed } from 'vue'
import { TABS, useUi } from '@/stores/ui'
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
import { haptic } from '@/interaction/device'
const ui = useUi()
const idx = computed(() => Math.max(0, TABS.findIndex((t) => t.id === ui.tab)))
function select(id: (typeof TABS)[number]['id']) {
  if (id !== ui.tab) haptic()
  ui.setTab(id)
}
</script>

<template>
  <nav aria-label="Primary" role="tablist" class="glass has-liquid relative mt-3 flex flex-none gap-1 self-center max-w-full rounded-[32px] p-1.5">
    <!-- one continuous glass drop that glides between tabs (and can be dragged) -->
    <LiquidIndicator variant="accent" draggable />
    <button
      v-for="(t, i) in TABS"
      :key="t.id"
      role="tab"
      :aria-selected="i === idx"
      :aria-label="t.l"
      :data-tip="t.l"
      class="relative grid h-11 w-[52px] min-w-0 shrink max-[399px]:w-[44px] cursor-pointer place-items-center rounded-[22px] border-0 bg-transparent transition-[color] duration-200"
      :style="{ color: i === idx ? 'var(--accent)' : 'var(--text2)' }"
      @click="select(t.id)"
    >
      <span class="ms text-[24px]" :style="{ fontVariationSettings: `'FILL' ${i === idx ? 1 : 'var(--ifill)'}` }">{{ t.i }}</span>
    </button>
  </nav>
</template>
