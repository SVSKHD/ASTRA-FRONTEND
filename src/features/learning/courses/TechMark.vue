<script setup lang="ts">
/**
 * A technology's mark: its initials on a tile whose hue is derived from its id (stable, never a
 * vendor logo). With `progress`, a ring shows the share of studiable lessons you have practised,
 * from recorded answers only; without evidence there is no ring.
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ id: string; name: string; size?: number; progress?: { done: number; of: number } | null }>(), { size: 44, progress: null })
const SHORT: Record<string, string> = { javascript: 'JS', typescript: 'TS', python: 'Py', go: 'Go', react: 'Re', vue: 'Vu', nodejs: 'No', sql: 'SQL', docker: 'Dk', jenkins: 'Je', 'system-design': 'SD', 'ai-engineering': 'AI' }
const initials = computed(() => SHORT[props.id] ?? props.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase().slice(0, 3))
const hue = computed(() => {
  let h = 0
  for (const ch of props.id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
})
const R = 46
const C = 2 * Math.PI * R
const frac = computed(() => (props.progress && props.progress.of ? Math.min(1, props.progress.done / props.progress.of) : 0))
</script>

<template>
  <span class="mark" :style="{ width: size + 'px', height: size + 'px', '--h': hue }" :title="name">
    <svg v-if="progress && progress.done > 0" class="ring" viewBox="0 0 100 100" role="img" :aria-label="`${progress.done} of ${progress.of} lessons practised`">
      <circle cx="50" cy="50" :r="R" class="track" />
      <circle cx="50" cy="50" :r="R" class="fill" :stroke-dasharray="`${C * frac} ${C}`" />
    </svg>
    <span class="tile" :style="{ fontSize: Math.round(size * (initials.length > 2 ? 0.28 : 0.34)) + 'px' }" aria-hidden="true">{{ initials }}</span>
  </span>
</template>

<style scoped>
.mark {
  position: relative;
  display: inline-grid;
  flex: none;
  place-items: center;
}
.tile {
  display: grid;
  width: 78%;
  height: 78%;
  place-items: center;
  border-radius: 28%;
  background: linear-gradient(150deg, oklch(0.62 0.15 var(--h)), oklch(0.46 0.13 calc(var(--h) + 25)));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.28),
    0 1px 2px rgb(0 0 0 / 0.18);
  color: #fff;
  font-weight: 750;
  letter-spacing: -0.02em;
}
.ring {
  position: absolute;
  inset: 0;
  transform: rotate(-90deg);
}
.ring circle {
  fill: none;
  stroke-width: 6;
}
.track {
  stroke: color-mix(in srgb, var(--text) 10%, transparent);
}
.fill {
  stroke: var(--ok);
  stroke-linecap: round;
}
</style>
