<script setup lang="ts">
/**
 * The run's step DAG: levels top to bottom (sequence), steps of one level side by side
 * (parallel). Plain SVG lines and absolutely placed buttons, laid out by dag.ts. Scrolls
 * sideways on narrow screens.
 */
import { computed } from 'vue'
import type { DagLayout } from './dag'
import { NODE_H, NODE_W } from './dag'
import { statusMeta } from './format'

const props = defineProps<{ layout: DagLayout; selected: string | null }>()
const emit = defineEmits<{ select: [key: string] }>()

const levelTops = computed(() => {
  const tops = new Map<number, { y: number; n: number }>()
  for (const n of props.layout.nodes) {
    const t = tops.get(n.level)
    tops.set(n.level, { y: n.y, n: (t?.n ?? 0) + 1 })
  }
  return [...tops.entries()].map(([level, t]) => ({ level, y: t.y, n: t.n }))
})
const hot = (k: string) => props.selected === k
</script>

<template>
  <div class="overflow-x-auto [scrollbar-width:thin]" data-test="dag">
    <div class="relative mx-auto" :style="{ width: layout.width + 'px', height: layout.height + 'px' }">
      <svg class="pointer-events-none absolute inset-0" :width="layout.width" :height="layout.height" aria-hidden="true">
        <path
          v-for="e in layout.edges"
          :key="e.from + '>' + e.to"
          :d="e.d"
          fill="none"
          :stroke="hot(e.from) || hot(e.to) ? 'var(--accent)' : 'var(--text3)'"
          :stroke-opacity="hot(e.from) || hot(e.to) ? 0.9 : 0.45"
          stroke-width="1.5"
        />
      </svg>
      <span
        v-for="t in levelTops.filter((x) => x.n > 1)"
        :key="'p' + t.level"
        class="absolute left-0 -translate-y-full pb-0.5 text-[.66em] font-semibold text-text3"
        :style="{ top: t.y + 'px', left: '12px' }"
        :data-test="'parallel-' + t.level"
        >{{ t.n }} in parallel</span
      >
      <button
        v-for="n in layout.nodes"
        :key="n.step.key"
        type="button"
        class="absolute flex cursor-pointer items-center gap-2 overflow-hidden rounded-[13px] border px-2 text-left text-text shadow-sm"
        :style="{
          left: n.x + 'px',
          top: n.y + 'px',
          width: NODE_W + 'px',
          height: NODE_H + 'px',
          borderColor: hot(n.step.key) ? 'var(--accent)' : 'var(--line)',
          borderStyle: n.iteration ? 'dashed' : 'solid',
          background: hot(n.step.key) ? 'var(--accent-soft)' : 'var(--glass-strong)',
        }"
        :aria-pressed="hot(n.step.key)"
        :aria-label="`${n.step.name || n.step.key}: ${statusMeta(n.step.status).l}`"
        :data-key="n.step.key"
        :data-level="n.level"
        @click="emit('select', n.step.key)"
      >
        <span class="ms text-[20px]" :style="{ color: statusMeta(n.step.status).c }">{{ statusMeta(n.step.status).i }}</span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-[.8em] font-[640]">{{ n.step.name || n.step.key }}</span>
          <span class="truncate text-[.68em] text-text2">
            {{ statusMeta(n.step.status).l }}<template v-if="n.iteration && n.step.iteration_index != null"> · #{{ n.step.iteration_index }}</template>
          </span>
          <span class="truncate font-mono text-[.62em] text-text3">{{ n.step.plugin_id ?? 'plugin unknown' }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
