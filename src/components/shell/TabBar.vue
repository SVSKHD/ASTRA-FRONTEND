<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { TABS, useUi } from '@/stores/ui'
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
import { haptic } from '@/interaction/device'
const ui = useUi()
const idx = computed(() => Math.max(0, TABS.findIndex((t) => t.id === ui.tab)))
function select(id: (typeof TABS)[number]['id']) {
  if (id !== ui.tab) haptic()
  ui.setTab(id)
}
/*
 * Keyboard: Alt+1…8 opens a tab from anywhere (e.code, so it works on every layout and with
 * Option on a Mac); inside the bar, ← → / Home / End move between tabs (v-roving).
 * Not while a dialog is open: the tab would change behind it.
 */
function onKey(e: KeyboardEvent) {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || ui.stack.length) return
  const n = /^Digit([1-9])$/.exec(e.code)?.[1]
  const t = n ? TABS[Number(n) - 1] : undefined
  if (!t) return
  e.preventDefault()
  select(t.id)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <nav v-roving aria-label="Primary" role="tablist" class="glass has-liquid relative mt-3 flex max-w-full flex-none gap-1 self-center rounded-[32px] p-1.5">
    <!-- one continuous glass drop that glides between tabs (and can be dragged) -->
    <LiquidIndicator variant="accent" draggable />
    <button
      v-for="(t, i) in TABS"
      :key="t.id"
      role="tab"
      :aria-selected="i === idx"
      :aria-label="t.l"
      :aria-keyshortcuts="`Alt+${i + 1}`"
      :data-tip="`${t.l} · Alt+${i + 1}`"
      class="relative grid h-11 w-[52px] min-w-0 max-[440px]:w-[42px] max-[359px]:w-[38px] cursor-pointer place-items-center rounded-[22px] border-0 bg-transparent transition-[color] duration-200"
      :style="{ color: i === idx ? 'var(--accent)' : 'var(--text2)' }"
      @click="select(t.id)"
    >
      <span class="ms text-[24px]" :style="{ fontVariationSettings: `'FILL' ${i === idx ? 1 : 'var(--ifill)'}` }">{{ t.i }}</span>
    </button>
  </nav>
</template>
