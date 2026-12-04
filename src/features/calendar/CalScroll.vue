<script setup lang="ts">
/** Scroll container for the calendar views: edge fades, up/down arrows, optional remembered position. */
import { nextTick, onMounted, ref } from 'vue'
import { useScrollFade } from '@/composables/useScrollFade'

const props = withDefaults(
  defineProps<{ contentClass?: string; upLabel?: string; downLabel?: string; pos?: number | null; arrowZ?: number }>(),
  { contentClass: '', upLabel: 'Scroll up', downLabel: 'Scroll down', pos: null, arrowZ: 3 },
)
const emit = defineEmits<{ scrolled: [top: number] }>()
const el = ref<HTMLElement | null>(null)
const { up, down, mask, check, goUp, goDown } = useScrollFade(el)
onMounted(() => {
  if (props.pos != null && el.value) {
    const p = props.pos
    el.value.scrollTop = p
    nextTick(() => requestAnimationFrame(() => {
      if (el.value && el.value.scrollTop !== p) el.value.scrollTop = p
      check()
    }))
  }
})
function onScroll() {
  if (el.value) emit('scrolled', el.value.scrollTop)
  check()
}
</script>

<template>
  <div class="relative h-full">
    <div
      ref="el"
      tabindex="0"
      class="h-full overflow-y-auto outline-none [scrollbar-width:none]"
      :class="contentClass"
      :style="{ maskImage: mask(), WebkitMaskImage: mask() }"
      @scroll.passive="onScroll"
    >
      <slot />
    </div>
    <button v-if="up" :aria-label="upLabel" class="cal-arrow top-1.5" :style="{ zIndex: arrowZ }" @click="goUp">
      <span class="ms text-[18px]">keyboard_arrow_up</span>
    </button>
    <button v-if="down" :aria-label="downLabel" class="cal-arrow bottom-1.5" :style="{ zIndex: arrowZ }" @click="goDown">
      <span class="ms text-[18px]">keyboard_arrow_down</span>
    </button>
  </div>
</template>

<style scoped>
.cal-arrow {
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
}
</style>
