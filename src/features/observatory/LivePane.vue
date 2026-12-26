<script setup lang="ts">
/**
 * Live: what needs attention, the run list (paged) and one run. The run's header, controls, step
 * DAG and live trace are the runtime workspace's RunDetail (same store, same polling, same
 * confirmations); the operations below it say which steps ran as Python and which used AI.
 * Desktop shows the list and the run side by side; phones show one at a time.
 */
import { computed, watch } from 'vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useActions } from '@/features/actions'
import RunDetail from '@/features/runtime/RunDetail.vue'
import { fmtInt, fmtTime, statusMeta } from '@/features/runtime/format'
import { useRuntime } from '@/features/runtime/store'
import type { Attention } from '@/services/observatory'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { attentionView } from './contracts'
import ObsState from './ObsState.vue'
import OperationsList from './OperationsList.vue'
import { RUNS_PAGE, useObservatory } from './store'

const obs = useObservatory()
const rt = useRuntime()
const ui = useUi()
const auth = useAuth()
const act = useActions()

const narrow = computed(() => ui.width < 900)
const showList = computed(() => !narrow.value || !obs.selectedId)
const showRun = computed(() => !narrow.value || !!obs.selectedId)

const attention = computed(() => (obs.attention.status === 'ready' ? obs.attention.data.map((a) => ({ a, v: attentionView(a, auth.isAdmin) })) : []))
function onAttention(a: Attention, action: string) {
  if (action === 'approvals') act.openInbox()
  else obs.selectRun(a.run.id)
}

const pageInfo = computed(() => {
  const r = obs.runs
  if (r.status !== 'ready') return null
  const { total, offset, items } = r.data
  return { from: offset + 1, to: offset + items.length, total, prev: offset > 0, next: offset + RUNS_PAGE < total }
})
const allRuns = computed({ get: () => obs.allRuns, set: (v: boolean) => void obs.setAllRuns(v) })

const graph = computed(() => rt.runId === obs.selectedId && rt.run?.engine === 'graph')
const openInRuntime = () => obs.selectedId && act.openRuntime({ runId: obs.selectedId })

// the Runtime dialog closes its run when it closes; this page keeps showing the run it had open
watch(
  () => ui.stack.includes('runtime'),
  (open, was) => {
    if (was && !open && obs.selectedId && rt.runId !== obs.selectedId) void rt.openRun(obs.selectedId)
  },
)
</script>

<template>
  <div class="min-h-0 flex-1" :class="narrow ? 'flex flex-col' : 'grid h-full grid-cols-[340px_minmax(0,1fr)] overflow-hidden'" :data-layout="narrow ? 'narrow' : 'wide'" data-test="live">
    <!-- attention + runs -->
    <section v-if="showList" class="flex min-h-0 flex-col overflow-y-auto border-sep [scrollbar-width:thin]" :class="narrow ? '' : 'border-r'" aria-label="Runs" data-test="live-list">
      <div class="flex flex-col gap-1.5 border-b border-sep p-3" data-test="attention">
        <span class="label">Needs attention</span>
        <ObsState :state="obs.attention" what="the attention list" empty="Nothing needs attention." @retry="obs.loadAttention">
          <ul class="flex flex-col gap-1.5">
            <li v-for="{ a, v } in attention" :key="a.run.id + a.reason" class="flex items-center gap-2 rounded-r2 bg-fill px-2.5 py-1.5" :data-reason="a.reason" data-test="attention-item">
              <span class="ms flex-none text-[18px]" :class="a.reason === 'failed' ? 'text-bad' : 'text-warn'" aria-hidden="true">{{ v.icon }}</span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-[.84em] font-[620]">{{ a.run.title || a.run.workflow_id || a.run.id }}</span>
                <span class="text-[.7em] text-text2">{{ v.label }} · {{ fmtTime(a.run.created_at) }}</span>
              </span>
              <button v-if="v.action === 'approvals'" type="button" class="chip flex-none" data-test="attention-approvals" @click="onAttention(a, 'approvals')">{{ v.actionLabel }}</button>
              <button v-else type="button" class="chip flex-none" data-test="attention-open" @click="onAttention(a, 'open')">{{ v.actionLabel }}</button>
            </li>
          </ul>
        </ObsState>
      </div>

      <div class="flex items-center gap-2 px-3 pt-3">
        <span class="label flex-1">Runs</span>
        <template v-if="auth.isAdmin">
          <span class="text-[.74em] text-text2">Everyone’s</span>
          <SwitchToggle v-model="allRuns" label="Show every user’s runs" />
        </template>
      </div>
      <div class="p-2 pt-1" data-test="runs">
        <ObsState :state="obs.runs" what="runs" empty="No runs recorded yet." @retry="obs.loadRuns">
          <ul v-if="obs.runs.status === 'ready'" class="flex flex-col">
            <li v-for="r in obs.runs.data.items" :key="r.id">
              <button
                type="button"
                class="flex w-full cursor-pointer flex-col gap-0.5 rounded-r2 border-0 bg-transparent px-2.5 py-2 text-left text-text hover:bg-hover"
                :class="{ '!bg-accent-soft': obs.selectedId === r.id }"
                :aria-current="obs.selectedId === r.id || undefined"
                data-test="run-row"
                @click="obs.selectRun(r.id)"
              >
                <span class="flex items-center gap-1.5">
                  <span class="ms text-[16px]" :style="{ color: statusMeta(r.status).c }">{{ statusMeta(r.status).i }}</span>
                  <span class="min-w-0 flex-1 truncate text-[.86em] font-[620]">{{ r.title || r.workflow_id || r.id }}</span>
                  <span class="flex-none text-[.7em] font-semibold" :style="{ color: statusMeta(r.status).c }">{{ statusMeta(r.status).l }}</span>
                </span>
                <span class="flex flex-wrap gap-x-2 text-[.7em] text-text2">
                  <span>{{ fmtTime(r.created_at) }}</span>
                  <span>{{ fmtInt(r.steps) }} steps</span>
                  <span>AI calls {{ fmtInt(r.ai_calls) }}</span>
                </span>
              </button>
            </li>
          </ul>
        </ObsState>
      </div>
      <div v-if="pageInfo" class="mt-auto flex items-center gap-2 border-t border-sep px-3 py-2 text-[.74em] text-text2">
        <span class="flex-1">{{ pageInfo.from }}–{{ pageInfo.to }} of {{ pageInfo.total }}</span>
        <button class="icon-btn" aria-label="Newer runs" :disabled="!pageInfo.prev" @click="obs.page(-1)"><span class="ms text-[18px]">chevron_left</span></button>
        <button class="icon-btn" aria-label="Older runs" :disabled="!pageInfo.next" @click="obs.page(1)"><span class="ms text-[18px]">chevron_right</span></button>
      </div>
    </section>

    <!-- one run -->
    <section v-if="showRun" class="min-h-0 overflow-y-auto [scrollbar-width:thin]" :class="narrow ? 'flex-1' : ''" aria-label="Run" data-test="live-run">
      <div v-if="!obs.selectedId" class="p-4 text-[.86em] text-text2">Choose a run to see its operations, AI calls and live trace.</div>
      <template v-else>
        <div class="flex flex-wrap items-center gap-2 px-4 pt-3">
          <button v-if="narrow" type="button" class="chip" data-test="back-to-runs" @click="obs.closeRun()"><span class="ms text-[16px]">arrow_back</span>Runs</button>
          <span class="flex-1" />
          <button v-if="graph" type="button" class="chip" data-test="open-runtime" @click="openInRuntime"><span class="ms text-[16px]">device_hub</span>Open in Runtime</button>
        </div>
        <RunDetail />
        <div class="flex flex-col gap-1.5 px-4 pb-6">
          <span class="label">Operations</span>
          <span v-if="obs.opsRefreshError" class="text-[.74em] text-text2" role="status">Couldn’t refresh: {{ obs.opsRefreshError.message }}</span>
          <ObsState :state="obs.operations" what="the operations" empty="This run has no operations recorded." @retry="obs.selectedId && obs.loadOperations(obs.selectedId)">
            <OperationsList v-if="obs.operations.status === 'ready'" :ops="obs.operations.data" />
          </ObsState>
        </div>
      </template>
    </section>
  </div>
</template>
