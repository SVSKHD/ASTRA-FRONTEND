<script setup lang="ts">
/**
 * A proposal's step graph, drawn like the runtime DAG (same sizes and rules): levels top to bottom
 * are the sequence, steps side by side on one level may run in parallel. Blocked steps (a draft or
 * missing plugin) are marked; nothing here runs anything.
 */
import { computed } from 'vue'
import { NODE_H, NODE_W } from '@/features/runtime/dag'
import type { ProposalDagLayout } from './format'

const props = defineProps<{ layout: ProposalDagLayout; selected: string | null }>()
const emit = defineEmits<{ select: [key: string] }>()
const levelTops = computed(() => {
  const tops = new Map<number, { y: number; n: number }>()
  for (const n of props.layout.nodes) tops.set(n.level, { y: n.y, n: (tops.get(n.level)?.n ?? 0) + 1 })
  return [...tops.entries()].map(([level, t]) => ({ level, ...t }))
})
const hot = (k: string) => props.selected === k
</script>

<template>
  <div class="overflow-x-auto [scrollbar-width:thin]" data-test="proposal-dag">
    <div class="relative mx-auto" :style="{ width: layout.width + 'px', height: layout.height + 'px' }">
      <svg class="pointer-events-none absolute inset-0" :width="layout.width" :height="layout.height" aria-hidden="true">
        <path v-for="e in layout.edges" :key="e.from + '>' + e.to" :d="e.d" fill="none" :stroke="hot(e.from) || hot(e.to) ? 'var(--accent)' : 'var(--text3)'" :stroke-opacity="hot(e.from) || hot(e.to) ? 0.9 : 0.45" stroke-width="1.5" />
      </svg>
      <span v-for="t in levelTops.filter((x) => x.n > 1)" :key="'p' + t.level" class="absolute -translate-y-full pb-0.5 text-[.66em] font-semibold text-text3" :style="{ top: t.y + 'px', left: '12px' }" :data-test="'parallel-' + t.level">{{ t.n }} in parallel</span>
      <button
        v-for="n in layout.nodes"
        :key="n.node.key"
        type="button"
        class="absolute flex cursor-pointer items-center gap-2 overflow-hidden rounded-[13px] border px-2 text-left text-text shadow-sm"
        :style="{
          left: n.x + 'px',
          top: n.y + 'px',
          width: NODE_W + 'px',
          height: NODE_H + 'px',
          borderColor: hot(n.node.key) ? 'var(--accent)' : n.node.blocked ? 'var(--warn)' : 'var(--line)',
          borderStyle: n.node.blocked ? 'dashed' : 'solid',
          background: hot(n.node.key) ? 'var(--accent-soft)' : 'var(--glass-strong)',
        }"
        :aria-pressed="hot(n.node.key)"
        :aria-label="`${n.node.name}: ${n.node.plugin || 'no plugin'}${n.node.blocked ? ', blocked' : ''}`"
        :data-key="n.node.key"
        :data-level="n.level"
        @click="emit('select', n.node.key)"
      >
        <span class="ms text-[20px]" :style="{ color: n.node.blocked ? 'var(--warn)' : 'var(--text2)' }">{{ n.node.blocked ? 'block' : n.node.foreach ? 'repeat' : n.node.has_condition ? 'call_split' : 'widgets' }}</span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-[.8em] font-[640]">{{ n.node.name }}</span>
          <span class="truncate text-[.68em] text-text2">{{ n.node.key }}<template v-if="n.node.blocked"> · blocked</template><template v-if="n.node.foreach"> · for each</template><template v-if="n.node.has_condition"> · conditional</template></span>
          <span class="truncate font-mono text-[.62em] text-text3">{{ n.node.plugin || 'plugin unknown' }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
