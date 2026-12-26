<script setup lang="ts">
/**
 * Runtime resources for the period (analytics.runtime and the duration percentiles). Values the
 * runtime did not measure say so, with how many executions were not measured. Artifact storage
 * is the HDD store's status now (/api/v1/artifact-store/status): free space is shown to admins
 * only (null = unknown), usage per agent is the caller's own unless they are an admin.
 */
import { computed } from 'vue'
import { fmtBytes, fmtInt, fmtMs } from '@/features/runtime/format'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const a = computed(() => (obs.analytics.status === 'ready' ? obs.analytics.data : null))
const rs = computed(() => a.value?.runtime ?? null)
const unmeasured = (n: number) => (n > 0 ? ` (${fmtInt(n)} ${n === 1 ? 'execution' : 'executions'} not measured)` : '')
const st = computed(() => (obs.storage.status === 'ready' ? obs.storage.data : null))
const STORE_CODES: Record<string, string> = {
  ok: 'Available',
  disabled: 'Switched off on this Aureon',
  marker_missing: 'The HDD is not mounted',
  outside_data_root: 'Misconfigured: not on the data disk',
  root_missing: 'The store folder does not exist yet',
  other_filesystem: 'Misconfigured: not on the HDD',
  low_space: 'Too little free space to accept writes',
}
const storeState = (code: string) => STORE_CODES[code] ?? code
const pct = (used: number, quota: number) => (quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0)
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
    <section class="flex flex-col gap-2" data-test="storage">
      <span class="label">Artifact storage (HDD)</span>
      <ObsState :state="obs.storage" what="artifact storage" empty="No storage status." @retry="obs.loadStorage">
        <template v-if="st">
          <div class="grid gap-2 sm:grid-cols-3">
            <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5">
              <span class="label">State</span>
              <span class="font-[620]" :class="st.available ? '' : 'text-warn'" data-field="store-state">{{ storeState(st.code) }}</span>
            </div>
            <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5">
              <span class="label">Free on the HDD</span>
              <span class="font-[620]" data-field="store-free">{{ fmtBytes(st.free_bytes) }}<template v-if="st.total_bytes != null"> of {{ fmtBytes(st.total_bytes) }}</template></span>
            </div>
            <div class="flex flex-col gap-0.5 rounded-r2 bg-fill px-3 py-2.5">
              <span class="label">Limits</span>
              <span class="text-[.84em]" data-field="store-limits">{{ fmtBytes(st.quota_bytes_per_agent) }} per agent · {{ fmtBytes(st.max_object_bytes) }} per object · kept {{ fmtInt(st.retention_days) }} days</span>
            </div>
          </div>
          <p v-if="!st.usage.length" class="m-0 rounded-r2 bg-fill px-3 py-2.5 text-[.84em] text-text2" data-test="store-usage-none">No agent has stored artifacts.</p>
          <div v-else class="flex flex-col overflow-hidden rounded-r2 bg-fill text-[.82em]" data-test="store-usage">
            <div v-for="u in st.usage" :key="u.agent_id" class="flex flex-col gap-1 border-b border-sep px-3 py-2 last:border-b-0" :data-agent="u.agent_id">
              <div class="flex flex-wrap items-baseline gap-2">
                <span class="flex-1 truncate font-[560]">{{ u.agent_id }}</span>
                <span data-field="used">{{ fmtBytes(u.stored_bytes + u.reserved_bytes) }} of {{ fmtBytes(u.quota_bytes) }}</span>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-sep" role="meter" :aria-label="'Quota used by ' + u.agent_id" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="pct(u.stored_bytes + u.reserved_bytes, u.quota_bytes)">
                <div class="h-full bg-accent" :style="{ width: pct(u.stored_bytes + u.reserved_bytes, u.quota_bytes) + '%' }" />
              </div>
              <span class="text-text2">
                {{ fmtInt(u.stored_objects) }} stored<template v-if="u.writing_objects"> · {{ fmtInt(u.writing_objects) }} being written</template><template v-if="u.verify_failed"> · <span class="text-warn" data-field="verify-failed">{{ fmtInt(u.verify_failed) }} failed checksum verification</span></template>
              </span>
            </div>
          </div>
        </template>
      </ObsState>
    </section>
  </div>
</template>
