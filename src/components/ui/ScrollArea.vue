<script setup lang="ts">
/**
 * Scrollable region with edge fades and up/down arrow buttons.
 * Put padding/gap on `contentClass`; the outer wrapper is a flex child that fills.
 */
import { ref } from 'vue'
import { useScrollFade } from '@/composables/useScrollFade'

defineProps<{ contentClass?: string; contentStyle?: Record<string, string> | string }>()
const el = ref<HTMLElement | null>(null)
const { up, down, mask, check, goUp, goDown } = useScrollFade(el)
defineExpose({ el, check })
</script>

<template>
  <div class="relative flex min-h-0 flex-[1_1_auto] flex-col">
    <div
      ref="el"
      class="min-h-0 flex-[1_1_auto] overflow-y-auto [scrollbar-width:none]"
      :class="contentClass"
      :style="[{ maskImage: mask(), WebkitMaskImage: mask() }, contentStyle as any]"
      @scroll.passive="check"
    >
      <slot />
    </div>
    <button v-if="up" aria-label="Scroll up" class="scroll-arrow top-1" @click="goUp">
      <span class="ms text-[18px]">keyboard_arrow_up</span>
    </button>
    <button v-if="down" aria-label="Scroll down" class="scroll-arrow bottom-1.5" @click="goDown">
      <span class="ms text-[18px]">keyboard_arrow_down</span>
    </button>
  </div>
</template>

<style scoped>
.scroll-arrow {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  width: 34px;
  height: 22px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background: var(--glass-strong);
  display: grid;
  place-items: center;
  cursor: pointer;
  color: var(--text2);
  z-index: 3;
}
</style>
