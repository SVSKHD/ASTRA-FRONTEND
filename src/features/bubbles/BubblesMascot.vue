<script setup lang="ts">
// TODO(port): Bubbles mascot SVG (prototype function Bub) — placeholder until ported.
import type { BubbleState } from './types'
withDefaults(defineProps<{ size: number; state: BubbleState; amp?: number; still?: boolean }>(), { amp: 0, still: false })
</script>

<template>
  <span
    role="img"
    :aria-label="`Bubbles, ${state}`"
    class="inline-block rounded-full"
    :style="{ width: size + 'px', height: size * 0.84 + 'px', background: 'radial-gradient(circle at 35% 30%, #fff, #d4e3ff 60%, #e0d4fb)' }"
  />
</template>
