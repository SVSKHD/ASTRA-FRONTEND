<script setup lang="ts">
/**
 * 6. AI transparency: every builder model call recorded for the open proposal and plugin proposal
 * (purpose, reason, provider, models, attempt, result, error, tokens, cost, duration, usage id),
 * the requirement's total, and /usage: one-time creation cost next to recurring execution cost.
 * Unknown stays unknown (never 0).
 */
import { computed, onMounted } from 'vue'
import type { BuilderAiCall, BuilderAiUsageSummary } from '@/services/builder.types'
import { fmtInt, fmtMs, fmtTime, fmtUsd, textOr, tokensText, usageCost } from './format'
import StateNote from './StateNote.vue'
import { useBuilder } from './store'

const b = useBuilder()
const calls = computed<BuilderAiCall[]>(() => {
  const all = [...(b.prop?.ai_calls ?? []), ...(b.plug?.ai_calls ?? [])]
  const seen = new Set<number>()
  return all.filter((c) => !seen.has(c.id) && seen.add(c.id)).sort((a, z) => a.id - z.id)
})
onMounted(() => {
  if (b.usage.status === 'idle') void b.loadUsage()
})
const rows = (u: BuilderAiUsageSummary) => [
  { l: 'Model calls', v: fmtInt(u.calls) },
  { l: 'Blocked (no call made)', v: fmtInt(u.blocked) },
  { l: 'Tokens', v: tokensText(u.input_tokens, u.output_tokens) },
  { l: 'Cost', v: usageCost(u) },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <section class="flex flex-col gap-1.5" aria-label="Model calls" data-test="calls">
      <span class="label">Model calls of the open proposal and plugin ({{ calls.length }})</span>
      <span v-if="!b.prop && !b.plug" class="text-[.8em] text-text2">Open a proposal or a plugin proposal to see its calls.</span>
      <span v-else-if="!calls.length" class="text-[.8em] text-text2" data-test="no-calls">No model call was made for these. Reuse and composition never call a model.</span>
      <div v-else class="overflow-x-auto rounded-r2 bg-fill [scrollbar-width:thin]" tabindex="0" role="region" aria-label="Model calls table">
        <table class="w-full border-collapse text-left text-[.74em]">
          <caption class="sr-only">Builder model calls</caption>
          <thead class="text-text2">
            <tr>
              <th v-for="h in ['When', 'Purpose', 'Reason', 'Provider', 'Model (requested → actual)', 'Attempt', 'Result', 'Error', 'Tokens', 'Cost', 'Duration', 'Usage id']" :key="h" scope="col" class="whitespace-nowrap border-b border-sep px-2 py-1.5 font-semibold">{{ h }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in calls" :key="c.id" class="border-b border-sep last:border-b-0" :data-call="c.id">
              <td class="whitespace-nowrap px-2 py-1">{{ fmtTime(c.at) }}</td>
              <td class="px-2 py-1">{{ c.purpose }}</td>
              <td class="px-2 py-1">{{ c.reason }}</td>
              <td class="px-2 py-1" data-col="provider">{{ textOr(c.provider) }}</td>
              <td class="whitespace-nowrap px-2 py-1 font-mono">{{ textOr(c.model_requested) }} → {{ textOr(c.model_actual) }}</td>
              <td class="px-2 py-1">{{ c.attempt }}<template v-if="c.retry_count != null"> ({{ c.retry_count }} retries)</template></td>
              <td class="px-2 py-1">{{ c.result }}</td>
              <td class="px-2 py-1 font-mono">{{ c.error_code ?? '—' }}</td>
              <td class="whitespace-nowrap px-2 py-1" data-col="tokens">{{ tokensText(c.input_tokens, c.output_tokens) }}</td>
              <td class="px-2 py-1" data-col="cost">{{ fmtUsd(c.cost_usd) }}</td>
              <td class="px-2 py-1" data-col="duration">{{ fmtMs(c.duration_ms) }}</td>
              <td class="px-2 py-1 font-mono">{{ c.usage_id ?? 'unknown' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="b.req" class="flex flex-col gap-1.5" aria-label="This requirement">
      <span class="label">This requirement (all its proposals)</span>
      <div class="flex flex-col overflow-hidden rounded-r2 bg-fill text-[.78em]" data-test="req-usage">
        <div v-for="r in rows(b.req.ai_usage)" :key="r.l" class="flex gap-2 border-b border-sep px-2.5 py-1 last:border-b-0"><span class="flex-1 text-text2">{{ r.l }}</span><span :data-field="r.l">{{ r.v }}</span></div>
      </div>
    </section>

    <section class="flex flex-col gap-1.5" aria-label="Creation and execution cost">
      <div class="flex items-center gap-2">
        <span class="label flex-1">Creation vs execution (all your builder work)</span>
        <button type="button" class="icon-btn" aria-label="Reload usage" @click="b.loadUsage()"><span class="ms text-[18px]">refresh</span></button>
      </div>
      <StateNote :state="b.usage" what="AI usage" @retry="b.loadUsage()">
        <div v-if="b.usage.status === 'ready'" class="grid gap-3 sm:grid-cols-2" data-test="usage">
          <div v-for="(u, k) in { 'Creation (one-time, builder AI)': b.usage.data.creation, 'Execution (runs of builder workflows)': b.usage.data.execution }" :key="k" class="flex flex-col gap-1">
            <span class="text-[.78em] font-[620]">{{ k }}</span>
            <div class="flex flex-col overflow-hidden rounded-r2 bg-fill text-[.78em]">
              <div v-for="r in rows(u)" :key="r.l" class="flex gap-2 border-b border-sep px-2.5 py-1 last:border-b-0"><span class="flex-1 text-text2">{{ r.l }}</span><span :data-field="r.l">{{ r.v }}</span></div>
            </div>
          </div>
          <div class="text-[.74em] text-text2 sm:col-span-2">
            Runs counted: {{ fmtInt(b.usage.data.runs_counted) }} ·
            {{ b.usage.data.published_workflows.length ? b.usage.data.published_workflows.map((w) => `${w.workflow_id} v${w.version} (${w.how}, ${w.runs} runs)`).join(' · ') : 'no published or reused builder workflows yet' }}
          </div>
        </div>
      </StateNote>
    </section>
  </div>
</template>
