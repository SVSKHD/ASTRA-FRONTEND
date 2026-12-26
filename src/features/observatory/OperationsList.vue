<script setup lang="ts">
/**
 * A run's operations: each step as Python, AI, not run or not recorded (Aureon's `kind`), why
 * (Aureon's explanation), the plugin's AI use and every AI call it made. Nothing is inferred here.
 */
import { computed } from 'vue'
import { fmtInt, fmtMs, statusMeta } from '@/features/runtime/format'
import type { RunOperations } from '@/services/observatory'
import AiCallRow from './AiCallRow.vue'
import { aiTotalsAttribution, costText, executionKind, operationKind, tokensText } from './contracts'

const props = defineProps<{ ops: RunOperations }>()
const PLUGIN_AI: Record<string, string> = { none: 'uses no AI', optional: 'may use AI', required: 'needs AI' }
const rows = computed(() =>
  props.ops.operations.map((o) => ({
    o,
    kind: operationKind(o.kind),
    meta: statusMeta(o.step.status),
    totals: aiTotalsAttribution(o.ai_totals),
    pluginAi: o.plugin_ai_usage == null ? null : PLUGIN_AI[o.plugin_ai_usage] ?? o.plugin_ai_usage,
  })),
)
const c = computed(() => props.ops.counts)
</script>

<template>
  <div class="flex flex-col gap-2" data-test="operations">
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="chip !cursor-default" data-test="op-python-only">
        <span class="ms text-[16px]">{{ ops.python_only ? 'code' : 'auto_awesome' }}</span>{{ ops.python_only ? 'Python-only run' : 'AI allowed in this run' }}
      </span>
      <span v-if="ops.ai_switched_off" class="chip !cursor-default" data-test="op-ai-off"><span class="ms text-[16px]">block</span>AI switched off for this workflow</span>
      <span v-if="ops.paused" class="chip !cursor-default" data-test="op-paused"><span class="ms text-[16px]">pause_circle</span>Paused</span>
    </div>
    <div class="flex flex-wrap gap-1.5 text-[.78em]" data-test="op-counts">
      <span class="chip !cursor-default">Python {{ c.python }}</span>
      <span class="chip !cursor-default">AI {{ c.ai }}</span>
      <span class="chip !cursor-default">Not run {{ c.not_run }}</span>
      <span class="chip !cursor-default">Not recorded {{ c.unknown }}</span>
    </div>
    <ol class="flex flex-col overflow-hidden rounded-r2 bg-fill">
      <li v-for="r in rows" :key="r.o.step.id" class="flex flex-col gap-1 border-b border-sep px-3 py-2 last:border-b-0" :data-kind="r.kind.kind" data-test="operation">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[.72em] font-semibold" :style="{ color: r.kind.color, background: `color-mix(in oklch, ${r.kind.color} 14%, transparent)` }" data-test="op-kind">
            <span class="ms text-[14px]" aria-hidden="true">{{ r.kind.icon }}</span>{{ r.kind.label }}
          </span>
          <span class="min-w-0 flex-1 truncate text-[.86em] font-[620]">{{ r.o.step.ordinal }}. {{ r.o.step.name || r.o.step.action }}</span>
          <span class="flex-none text-[.72em] font-semibold" :style="{ color: r.meta.c }">{{ r.meta.l }}</span>
        </div>
        <p class="m-0 text-[.8em] leading-snug text-text2 [text-wrap:pretty]" data-test="op-explanation">{{ r.o.explanation }}</p>
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[.72em] text-text2">
          <span>Plugin {{ r.o.step.plugin_id ? `${r.o.step.plugin_id}${r.o.step.plugin_version ? '@' + r.o.step.plugin_version : ''}` : 'none' }}</span>
          <span v-if="r.pluginAi" data-test="op-plugin-ai">Plugin {{ r.pluginAi }}</span>
          <span v-if="r.o.replaces_ai_purpose" data-test="op-replaces">Replaces AI for “{{ r.o.replaces_ai_purpose }}”</span>
          <span>Attempt {{ r.o.step.attempt }} of {{ r.o.step.max_attempts }}</span>
          <span v-if="r.o.step.error_code" class="text-bad">Error {{ r.o.step.error_code }}</span>
        </div>
        <ul v-if="r.o.executions.length" class="flex flex-col gap-0.5 text-[.72em] text-text2" data-test="op-executions">
          <li v-for="x in r.o.executions" :key="x.id">
            Execution {{ x.plugin_id }}@{{ x.plugin_version }} · {{ x.status }} · {{ executionKind(x).label }} · {{ fmtMs(x.duration_ms) }} · AI calls {{ fmtInt(x.ai_calls) }}<template v-if="x.error_code"> · {{ x.error_code }}</template>
          </li>
        </ul>
        <template v-if="r.o.ai_calls.length">
          <span class="text-[.72em] text-text2" data-test="op-ai-totals">
            {{ r.totals.calls }} AI {{ r.totals.calls === 1 ? 'call' : 'calls' }} · tokens {{ tokensText(r.totals.tokens) }} · cost {{ costText(r.totals.costUsd) }}
          </span>
          <ul class="flex flex-col overflow-hidden rounded-r2 border border-sep">
            <AiCallRow v-for="call in r.o.ai_calls" :key="call.id" :call="call" />
          </ul>
        </template>
        <span v-else-if="r.kind.kind === 'ai'" class="text-[.72em] text-text2">No AI call recorded for this step.</span>
      </li>
    </ol>
  </div>
</template>
