<script setup lang="ts">
/** Failures for the period, grouped by workflow, plugin and error; each sample run opens in Live. */
import { fmtInt, fmtTime } from '@/features/runtime/format'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const short = (id: string) => (id.length > 12 ? `${id.slice(0, 8)}…` : id)
</script>

<template>
  <div class="flex flex-col gap-2" data-test="failures">
    <ObsState :state="obs.failures" what="failures" empty="No failures recorded in this period." @retry="obs.loadFailures">
      <ul v-if="obs.failures.status === 'ready'" class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <li v-for="(f, i) in obs.failures.data" :key="i" class="flex flex-col gap-1 border-b border-sep px-3 py-2 last:border-b-0" data-test="failure-group">
          <span class="flex flex-wrap items-center gap-2">
            <span class="text-[1.05em] font-[680] tabular-nums text-bad" data-field="count">{{ fmtInt(f.count) }}×</span>
            <span class="font-mono text-[.82em] font-[600]">{{ f.plugin_id }}</span>
            <span class="text-[.78em] text-text2">{{ f.error_class ?? 'error class not recorded' }}<template v-if="f.error_code"> · {{ f.error_code }}</template></span>
          </span>
          <span class="flex flex-wrap gap-x-3 text-[.74em] text-text2">
            <span>Workflow {{ f.workflow_id ?? 'none' }}</span>
            <span>Last {{ fmtTime(f.last_at) }}</span>
          </span>
          <span v-if="f.sample_run_ids.length" class="flex flex-wrap items-center gap-1.5">
            <span class="text-[.72em] text-text2">Sample runs</span>
            <button v-for="id in f.sample_run_ids" :key="id" type="button" class="chip !h-6 font-mono text-[.7em]" :title="id" data-test="sample-run" @click="obs.selectRun(id)">{{ short(id) }}</button>
          </span>
        </li>
      </ul>
    </ObsState>
  </div>
</template>
