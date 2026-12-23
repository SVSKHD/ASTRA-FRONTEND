<script setup lang="ts">
/**
 * Front and back muscle map: Astra's own drawing (no third-party artwork; see
 * data/LICENSE.md). Primary muscles fill with the accent, secondary with a lighter accent; the
 * colours are theme tokens, so it reads in every theme. With `interactive`, each muscle is a
 * button (Enter / Space / tap) that emits `pick`, e.g. to filter the library.
 */
import { computed } from 'vue'
import { MUSCLE_LABEL } from './catalogue'
import type { Muscle } from './types'

const props = withDefaults(
  defineProps<{ primary?: string[]; secondary?: string[]; selected?: string; interactive?: boolean; size?: number; labels?: boolean; counts?: Record<string, number> }>(),
  { primary: () => [], secondary: () => [], selected: '', interactive: false, size: 150, labels: true, counts: undefined },
)
const emit = defineEmits<{ pick: [muscle: Muscle] }>()

type Shape = { d: string; m: Muscle }
const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) =>
  rot
    ? `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${2 * rx},0 a${rx},${ry} 0 1,0 ${-2 * rx},0 Z|${rot},${cx},${cy}`
    : `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${2 * rx},0 a${rx},${ry} 0 1,0 ${-2 * rx},0 Z`
/** mirror a left-side path across the body's centre line (x = 60) */
const mirror = (d: string) => {
  const [path, rot] = d.split('|')
  const flipped = path.replace(/([MLCQ])([^MLCQaZz]+)/g, (_, c: string, nums: string) =>
    c + nums.trim().split(/[\s,]+/).map((v, i) => (i % 2 === 0 ? String(120 - Number(v)) : v)).join(','),
  ).replace(/a([\d.]+),([\d.]+) 0 1,0 ([-\d.]+),0 a([\d.]+),([\d.]+) 0 1,0 ([-\d.]+),0/g, (_, a, b, c, d2, e, f) => `a${a},${b} 0 1,0 ${-Number(c)},0 a${d2},${e} 0 1,0 ${-Number(f)},0`)
  return rot ? `${flipped}|${-Number(rot.split(',')[0])},${120 - Number(rot.split(',')[1])},${rot.split(',')[2]}` : flipped
}
const pair = (d: string, m: Muscle): Shape[] => [{ d, m }, { d: mirror(d), m }]

const FRONT: Shape[] = [
  { d: 'M55,31 h10 v8 h-10 Z', m: 'neck' },
  ...pair('M53,39 L43,44 L55,45 Z', 'traps'),
  ...pair(ell(34, 50, 8, 9), 'shoulders'),
  ...pair('M58,45 C49,43 41,46 40,54 C41,64 50,68 58,66 Z', 'chest'),
  ...pair(ell(31, 71, 5, 12), 'biceps'),
  ...pair(ell(28, 102, 4.5, 14, 8), 'forearms'),
  { d: 'M51,70 h18 a4,4 0 0 1 4,4 v34 a6,6 0 0 1 -6,6 h-14 a6,6 0 0 1 -6,-6 v-34 a4,4 0 0 1 4,-4 Z', m: 'abdominals' },
  ...pair(ell(45, 90, 3.6, 14), 'abdominals'),
  ...pair(ell(42, 134, 3.6, 9), 'abductors'),
  ...pair(ell(55.5, 148, 3.6, 13), 'adductors'),
  ...pair(ell(47.5, 157, 7.5, 22), 'quadriceps'),
  ...pair(ell(48, 204, 5, 17), 'calves'),
]
const BACK: Shape[] = [
  { d: 'M55,31 h10 v6 h-10 Z', m: 'neck' },
  { d: 'M60,34 L45,44 L60,64 L75,44 Z', m: 'traps' },
  ...pair(ell(34, 50, 8, 9), 'shoulders'),
  ...pair('M44,57 C41,71 45,87 54,96 L57,68 Z', 'lats'),
  { d: 'M53,64 h14 a2,2 0 0 1 2,2 v18 h-18 v-18 a2,2 0 0 1 2,-2 Z', m: 'middle back' },
  { d: 'M52,88 h16 v18 a4,4 0 0 1 -4,4 h-8 a4,4 0 0 1 -4,-4 Z', m: 'lower back' },
  ...pair(ell(30, 72, 5, 12), 'triceps'),
  ...pair(ell(28, 102, 4.5, 14, 8), 'forearms'),
  ...pair(ell(41, 128, 3.4, 8), 'abductors'),
  ...pair(ell(51, 133, 9.5, 11), 'glutes'),
  ...pair(ell(49, 163, 7.5, 20), 'hamstrings'),
  ...pair(ell(48, 205, 6, 17), 'calves'),
]
/** a plain silhouette both sides share */
const BODY = [
  ell(60, 18, 11, 13),
  'M54,30 h12 v10 h-12 Z',
  'M36,41 C44,38 76,38 84,41 C92,44 93,52 91,60 L86,84 C83,96 80,108 80,118 L82,136 C83,142 78,144 76,146 L44,146 C42,144 37,142 38,136 L40,118 C40,108 37,96 34,84 L29,60 C27,52 28,44 36,41 Z',
  'M29,46 C24,50 22,62 23,74 L21,98 L20,124 C20,132 24,134 27,132 L32,104 L36,82 L38,62 Z',
  'M91,46 C96,50 98,62 97,74 L99,98 L100,124 C100,132 96,134 93,132 L88,104 L84,82 L82,62 Z',
  'M41,140 C38,160 39,178 41,186 C42,200 41,220 43,234 C45,240 53,240 54,234 C56,214 57,196 57,184 C58,170 59,156 60,146 Z',
  'M79,140 C82,160 81,178 79,186 C78,200 79,220 77,234 C75,240 67,240 66,234 C64,214 63,196 63,184 C62,170 61,156 60,146 Z',
]
const split = (d: string) => {
  const [path, rot] = d.split('|')
  return { path, transform: rot ? `rotate(${rot})` : undefined }
}
const fill = (m: Muscle) =>
  props.primary.includes(m) ? 'var(--accent)' : props.secondary.includes(m) ? 'color-mix(in oklch, var(--accent) 42%, transparent)' : props.counts && props.counts[m] ? heat(props.counts[m]) : 'color-mix(in oklch, var(--text) 9%, transparent)'
const maxCount = computed(() => Math.max(1, ...Object.values(props.counts ?? {})))
const heat = (n: number) => `color-mix(in oklch, var(--accent) ${Math.round(18 + (n / maxCount.value) * 72)}%, transparent)`
const label = (m: Muscle) => MUSCLE_LABEL[m] + (props.primary.includes(m) ? ' (primary)' : props.secondary.includes(m) ? ' (secondary)' : props.counts?.[m] ? ` (${props.counts[m]} sets)` : '')
const named = computed(() => [...props.primary, ...props.secondary.filter((m) => !props.primary.includes(m))])
function onKey(e: KeyboardEvent, m: Muscle) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    emit('pick', m)
  }
}
const sides = [
  { k: 'Front', shapes: FRONT },
  { k: 'Back', shapes: BACK },
]
</script>

<template>
  <figure class="mm m-0 flex flex-col items-center gap-1.5" :aria-label="named.length ? 'Muscles: ' + named.map((m) => MUSCLE_LABEL[m as Muscle] ?? m).join(', ') : 'Muscle map'">
    <div class="flex items-start justify-center gap-2">
      <div v-for="s in sides" :key="s.k" class="flex flex-col items-center gap-1">
        <svg :width="size * 0.48" :height="size" viewBox="0 0 120 245" role="group" :aria-label="s.k">
          <path v-for="(d, i) in BODY" :key="i" :d="split(d).path" class="body" />
          <path
            v-for="(sh, i) in s.shapes"
            :key="sh.m + i"
            :d="split(sh.d).path"
            :transform="split(sh.d).transform"
            :fill="fill(sh.m)"
            class="mus"
            :class="{ sel: selected === sh.m, int: interactive }"
            v-bind="interactive ? { role: 'button', tabindex: i % 2 && sh.m !== 'neck' ? -1 : 0, 'aria-label': label(sh.m), 'aria-pressed': selected === sh.m } : { 'aria-hidden': 'true' }"
            @click="interactive && emit('pick', sh.m)"
            @keydown="interactive && onKey($event, sh.m)"
          >
            <title>{{ label(sh.m) }}</title>
          </path>
        </svg>
        <span v-if="labels" class="text-[.7em] font-semibold text-text3">{{ s.k }}</span>
      </div>
    </div>
    <figcaption v-if="labels && (primary.length || secondary.length)" class="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[.74em] text-text2">
      <span v-if="primary.length" class="flex items-center gap-1.5"><i class="dot" style="background: var(--accent)" />{{ primary.map((m) => MUSCLE_LABEL[m as Muscle] ?? m).join(', ') }}</span>
      <span v-if="secondary.length" class="flex items-center gap-1.5"><i class="dot" style="background: color-mix(in oklch, var(--accent) 42%, transparent)" />{{ secondary.map((m) => MUSCLE_LABEL[m as Muscle] ?? m).join(', ') }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
.body {
  fill: color-mix(in oklch, var(--text) 5%, transparent);
  stroke: color-mix(in oklch, var(--text) 16%, transparent);
  stroke-width: 0.8;
}
.mus {
  stroke: color-mix(in oklch, var(--bg) 70%, transparent);
  stroke-width: 0.6;
  transition: fill 0.25s var(--ease-out, ease);
}
.mus.int {
  cursor: pointer;
}
.mus.int:hover,
.mus.int:focus-visible {
  stroke: var(--accent);
  stroke-width: 1.4;
  outline: none;
}
.mus.sel {
  stroke: var(--text);
  stroke-width: 1.4;
}
.dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
@media (prefers-reduced-motion: reduce) {
  .mus {
    transition: none;
  }
}
</style>
