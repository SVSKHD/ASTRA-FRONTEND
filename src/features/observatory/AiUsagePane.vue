<script setup lang="ts">
/**
 * AI usage for the period: Python-only and AI-dependency ratios, calls by purpose and category
 * (tokens and known cost, with how many calls had an unknown cost), the estimated avoided calls
 * with Aureon's method, and the most recent AI calls. Unknown values read "unknown", never 0.
 */
import { computed } from 'vue'
import { fmtInt } from '@/features/runtime/format'
import type { AiBreakdown, Analytics } from '@/services/observatory'
import AiCallRow from './AiCallRow.vue'
import { aiTotalsAttribution, analyticsCost, analyticsTokens, costText, estimateView, ratioText, tokensText } from './contracts'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const a = computed<Analytics | null>(() => (obs.analytics.status === 'ready' ? obs.analytics.data : null))
const est = computed(() => (a.value ? estimateView(a.value.estimated_avoided_ai_calls) : null))
const rows = (list: AiBreakdown[]) => list.map((r) => ({ key: r.key, ...aiTotalsAttribution(r) }))
const purposes = computed(() => (a.value ? rows(a.value.ai_by_purpose) : []))
const categories = computed(() => (a.value ? rows(a.value.ai_by_category) : []))
/** bar width for a ratio; null (unknown) draws no bar at all */
const bar = (r: number | null) => (r == null ? null : `${Math.max(0, Math.min(1, r)) * 100}%`)
</script>

<template>
  <div class="flex flex-col gap-4" data-test="usage">
    <ObsState :state="obs.analytics" what="AI usage" empty="No executions or AI calls recorded in this period." @retry="obs.loadAnalytics">
      <template v-if="a">
        <div class="grid gap-2 sm:grid-cols-2">
          <div v-for="m in [
            { k: 'python', l: 'Python-only executions', r: a.python_only_ratio, n: `${fmtInt(a.totals.python_only)} of ${fmtInt(a.totals.executions)} executions` },
            { k: 'ai', l: 'AI dependency', r: a.ai_dependency_ratio, n: `${fmtInt(a.totals.ai_assisted)} AI-assisted executions` },
          ]" :key="m.k" class="flex flex-col gap-1 rounded-r2 bg-fill px-3 py-2.5" :data-test="'ratio-' + m.k">
            <span class="label">{{ m.l }}</span>
            <span class="text-[1.4em] font-[680] tabular-nums" data-test="ratio-value">{{ ratioText(m.r) }}</span>
            <div v-if="bar(m.r) !== null" class="h-1.5 overflow-hidden rounded-full bg-[var(--sep)]" aria-hidden="true"><div class="h-full rounded-full bg-accent" :style="{ width: bar(m.r)! }" /></div>
            <span class="text-[.74em] text-text2">{{ m.n }}</span>
          </div>
        </div>
        <div class="grid gap-2 sm:grid-cols-3">
          <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5"><span class="label">AI calls</span><span class="text-[1.1em] font-[650]" data-test="ai-calls">{{ fmtInt(a.ai_calls) }}</span></div>
          <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5"><span class="label">Tokens</span><span class="text-[.92em] font-[620]" data-test="ai-tokens">{{ tokensText(analyticsTokens(a)) }}</span></div>
          <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5"><span class="label">Known cost</span><span class="text-[.92em] font-[620]" data-test="ai-cost">{{ costText(analyticsCost(a)) }}</span></div>
        </div>
        <div v-if="est" class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5" data-test="estimate">
          <span class="text-[.9em] font-[620]">{{ est.text }}</span>
          <span class="text-[.76em] text-text2">How: {{ est.method }}</span>
        </div>
        <div v-for="g in [{ k: 'purpose', l: 'By purpose', rows: purposes }, { k: 'category', l: 'By category', rows: categories }]" :key="g.k" class="flex flex-col gap-1" :data-test="'by-' + g.k">
          <span class="label">{{ g.l }}</span>
          <span v-if="!g.rows.length" class="text-[.8em] text-text2">No AI calls in this period.</span>
          <div v-else class="overflow-x-auto rounded-r2 bg-fill">
            <table class="w-full border-collapse text-left text-[.78em]">
              <thead class="text-text2"><tr><th class="px-2.5 py-1.5 font-semibold">{{ g.k === 'purpose' ? 'Purpose' : 'Category' }}</th><th class="px-2.5 py-1.5 font-semibold">Calls</th><th class="px-2.5 py-1.5 font-semibold">Tokens</th><th class="px-2.5 py-1.5 font-semibold">Cost</th></tr></thead>
              <tbody>
                <tr v-for="r in g.rows" :key="r.key" class="border-t border-sep" data-test="breakdown-row">
                  <td class="px-2.5 py-1.5 font-[600]">{{ r.key }}</td>
                  <td class="px-2.5 py-1.5 tabular-nums">{{ fmtInt(r.calls) }}</td>
                  <td class="px-2.5 py-1.5" data-field="tokens">{{ tokensText(r.tokens) }}</td>
                  <td class="px-2.5 py-1.5" data-field="cost">{{ costText(r.costUsd) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </ObsState>

    <div class="flex flex-col gap-1" data-test="recent-calls">
      <span class="label">Recent AI calls</span>
      <ObsState :state="obs.aiCalls" what="AI calls" empty="No AI calls recorded in this period." @retry="obs.loadAiCalls">
        <ul v-if="obs.aiCalls.status === 'ready'" class="flex flex-col overflow-hidden rounded-r2 bg-fill">
          <AiCallRow v-for="c in obs.aiCalls.data.items" :key="c.id" :call="c" show-time />
        </ul>
        <span v-if="obs.aiCalls.status === 'ready' && obs.aiCalls.data.total > obs.aiCalls.data.items.length" class="text-[.72em] text-text2">Newest {{ obs.aiCalls.data.items.length }} of {{ fmtInt(obs.aiCalls.data.total) }}.</span>
      </ObsState>
    </div>
  </div>
</template>
