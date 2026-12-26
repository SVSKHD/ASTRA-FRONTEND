<script setup lang="ts">
/**
 * Runtime resources for the period (analytics.runtime and the duration percentiles). Values the
 * runtime did not measure say so, with how many executions were not measured. Artifact storage
 * metrics are not part of this API: they arrive with the storage workstream.
 */
import { computed } from 'vue'
import { fmtBytes, fmtInt, fmtMs } from '@/features/runtime/format'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const a = computed(() => (obs.analytics.status === 'ready' ? obs.analytics.data : null))
const rs = computed(() => a.value?.runtime ?? null)
const unmeasured = (n: number) => (n > 0 ? ` (${fmtInt(n)} ${n === 1 ? 'execution' : 'executions'} not measured)` : '')
const entries = (o: Record<string, unknown> | undefined) =>
  Object.entries(o ?? {})
    .filter((e): e is [string, number] => typeof e[1] === 'number')
    .sort((x, y) => y[1] - x[1])
</script>

<template>
  <div class="flex flex-col gap-3" data-test="resources">
    <ObsState :state="obs.analytics" what="resources" empty="No executions recorded in this period." @retry="obs.loadAnalytics">
      <template v-if="a">
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5"><span class="label">Duration p50</span><span class="font-[620]" data-field="duration-p50">{{ fmtMs(a.duration_p50_ms) }}</span></div>
          <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5"><span class="label">Duration p95</span><span class="font-[620]" data-field="duration-p95">{{ fmtMs(a.duration_p95_ms) }}</span></div>
        </div>
        <p v-if="!rs" class="m-0 rounded-r2 bg-fill px-3 py-2.5 text-[.84em] text-text2" data-test="runtime-none">Aureon reported no runtime measurements for this period.</p>
        <template v-else>
          <div class="flex flex-col overflow-hidden rounded-r2 bg-fill text-[.82em]" data-test="runtime">
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">CPU time (total)</span><span data-field="cpu">{{ fmtMs(rs.cpu_ms_total) }}{{ unmeasured(rs.cpu_unmeasured) }}</span></div>
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">Peak memory (highest)</span><span data-field="memory">{{ fmtBytes(rs.peak_memory_max_bytes) }}{{ unmeasured(rs.peak_memory_unmeasured) }}</span></div>
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">Queue time p50 · p95</span><span data-field="queue">{{ fmtMs(rs.queue_p50_ms) }} · {{ fmtMs(rs.queue_p95_ms) }}{{ unmeasured(rs.queue_unmeasured) }}</span></div>
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">Timed out</span><span data-field="timed-out">{{ fmtInt(rs.timed_out) }}</span></div>
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">Cancelled</span><span data-field="cancelled">{{ fmtInt(rs.cancelled) }}</span></div>
            <div class="flex gap-2 border-b border-sep px-3 py-1.5"><span class="flex-1 text-text2">Executions with policy violations</span><span data-field="violations">{{ fmtInt(rs.policy_violation_executions) }}</span></div>
            <div class="flex gap-2 px-3 py-1.5"><span class="flex-1 text-text2">Isolation refused</span><span data-field="isolation-refused">{{ fmtInt(rs.isolation_refused) }}</span></div>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <div v-for="g in [{ k: 'isolation', l: 'By isolation', rows: entries(rs.by_isolation) }, { k: 'source', l: 'Measured by', rows: entries(rs.by_resource_source) }]" :key="g.k" class="flex flex-col gap-1" :data-test="'by-' + g.k">
              <span class="label">{{ g.l }}</span>
              <span v-if="!g.rows.length" class="text-[.8em] text-text2">Nothing recorded.</span>
              <div v-else class="flex flex-wrap gap-1.5"><span v-for="[k, n] in g.rows" :key="k" class="chip !cursor-default">{{ k }} {{ fmtInt(n) }}</span></div>
            </div>
          </div>
        </template>
      </template>
    </ObsState>
    <p class="m-0 flex items-start gap-2 text-[.78em] text-text2" data-test="storage-note">
      <span class="ms text-[17px]" aria-hidden="true">info</span>Artifact storage metrics arrive with the storage workstream; they are not measured here yet.
    </p>
  </div>
</template>
