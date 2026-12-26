<script setup lang="ts">
/** Plugin reuse for the period (analytics.plugins): runs, workflows, success rate and the AI purpose a plugin replaces. */
import { computed } from 'vue'
import { fmtInt, fmtMs } from '@/features/runtime/format'
import { ratioText } from './contracts'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const plugins = computed(() => (obs.analytics.status === 'ready' ? [...obs.analytics.data.plugins].sort((x, y) => y.distinct_runs - x.distinct_runs) : []))
</script>

<template>
  <div class="flex flex-col gap-2" data-test="reuse">
    <ObsState :state="obs.analytics" what="plugin reuse" empty="No plugin executions recorded in this period." @retry="obs.loadAnalytics">
      <span v-if="!plugins.length" class="text-[.84em] text-text2">No plugin executions recorded in this period.</span>
      <ul v-else class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <li v-for="p in plugins" :key="p.plugin_id + '@' + p.plugin_version" class="flex flex-col gap-0.5 border-b border-sep px-3 py-2 last:border-b-0" data-test="plugin-row">
          <span class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-[.84em] font-[600]">{{ p.plugin_id }}@{{ p.plugin_version }}</span>
            <span v-if="p.replaces_ai_purpose" class="chip !cursor-default !h-6 text-[.72em]" data-test="replaces"><span class="ms text-[14px]">code</span>Replaces AI: {{ p.replaces_ai_purpose }}</span>
          </span>
          <span class="flex flex-wrap gap-x-3 gap-y-0.5 text-[.74em] text-text2">
            <span>{{ fmtInt(p.distinct_runs) }} runs</span>
            <span>{{ fmtInt(p.distinct_workflows) }} workflows</span>
            <span>{{ fmtInt(p.executions) }} executions</span>
            <span>Success <span class="text-text" data-field="success">{{ ratioText(p.success_rate) }}</span></span>
            <span>{{ fmtInt(p.failed) }} failed</span>
            <span>{{ fmtInt(p.python_only) }} Python-only</span>
            <span>p50 {{ fmtMs(p.p50_ms) }} · p95 {{ fmtMs(p.p95_ms) }}</span>
          </span>
        </li>
      </ul>
    </ObsState>
  </div>
</template>
