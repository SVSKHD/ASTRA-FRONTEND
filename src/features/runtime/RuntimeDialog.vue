<script setup lang="ts">
/**
 * Workflow runtime workspace (Phase 3): workflows → run history (paged, filtered by status) →
 * one run with its step DAG, live status and controls. Desktop shows the list and the run side by
 * side; phones show one at a time. Every row comes from Aureon; nothing is sampled or invented.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect, { type SelectOption } from '@/components/ui/MenuSelect.vue'
import type { RuntimeRunStatus } from '@/services/runtime.types'
import { useUi } from '@/stores/ui'
import { aiIndicator, fmtInt, fmtTime, RUN_STATUSES, runStateLabel, statusMeta } from './format'
import RunDetail from './RunDetail.vue'
import { RUNS_PAGE, useRuntime } from './store'

const props = defineProps<{ runId?: string; workflowId?: string }>()
const ui = useUi()
const rt = useRuntime()
const narrow = computed(() => ui.width < 900)
const pane = ref<'list' | 'run'>(props.runId ? 'run' : 'list')

const wfOptions = computed<SelectOption[]>(() => {
  const all: SelectOption = { value: '', label: 'All workflows', icon: 'select_all' }
  const w = rt.workflows
  return w.status === 'ready' ? [all, ...w.data.items.map((x) => ({ value: x.id, label: x.title || x.id, hint: x.id }))] : [all]
})
const statusOptions = computed<SelectOption[]>(() => [{ value: '', label: 'Any status' }, ...RUN_STATUSES.map((s) => ({ value: s, label: statusMeta(s).l, icon: statusMeta(s).i }))])
const wf = computed({ get: () => rt.workflowId ?? '', set: (v: string) => void rt.setWorkflow(v || null) })
const st = computed({ get: () => rt.status ?? '', set: (v: string) => void rt.setStatus((v || null) as RuntimeRunStatus | null) })

const pageInfo = computed(() => {
  const r = rt.runs
  if (r.status !== 'ready') return null
  const { total, offset, items } = r.data
  return { from: offset + 1, to: offset + items.length, total, prev: offset > 0, next: offset + RUNS_PAGE < total }
})

function open(id: string) {
  pane.value = 'run'
  void rt.openRun(id)
}
function back() {
  pane.value = 'list'
  rt.closeRun()
}

onMounted(() => {
  void rt.loadWorkflows()
  rt.workflowId = props.workflowId ?? rt.workflowId
  void rt.loadRuns()
  if (props.runId) void rt.openRun(props.runId)
})
// leaving the workspace stops all polling
onBeforeUnmount(() => rt.closeRun())

const showList = computed(() => !narrow.value || pane.value === 'list')
const showRun = computed(() => !narrow.value || pane.value === 'run')
const bodyClass = computed(() => (narrow.value ? 'flex flex-col' : 'grid grid-cols-[320px_minmax(0,1fr)] !overflow-y-hidden h-full'))
</script>

<template>
  <GlassDialog name="runtime" label="Workflow runtime" title="Workflow runtime" subtitle="Aureon graph runs · live status and controls" icon="device_hub" size="L" tall :scroll="false">
    <div class="min-h-0 flex-1" :class="bodyClass">
      <!-- list -->
      <section v-if="showList" class="flex min-h-0 flex-col border-sep" :class="narrow ? '' : 'border-r'" aria-label="Runs">
        <div class="flex flex-col gap-2 border-b border-sep p-3">
          <MenuSelect v-model="wf" :options="wfOptions" label="Workflow" variant="field" />
          <MenuSelect v-model="st" :options="statusOptions" label="Status" variant="chip" />
          <span v-if="rt.workflows.status === 'error'" class="text-[.74em] text-text2">Workflows: {{ rt.workflows.message }}</span>
          <span v-else-if="rt.workflows.status === 'empty'" class="text-[.74em] text-text2">No workflows are registered.</span>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]" data-test="runs">
          <div v-if="rt.runs.status === 'loading' || rt.runs.status === 'idle'" class="p-3 text-[.84em] text-text2">Loading runs…</div>
          <div v-else-if="rt.runs.status === 'error'" class="flex flex-col gap-2 p-3 text-[.84em]" role="alert" data-test="runs-error">
            <span class="font-semibold text-bad">Couldn’t load runs</span>
            <span class="text-text2">{{ rt.runs.message }}</span>
            <button v-if="rt.runs.retryable" class="btn btn-quiet self-start" @click="rt.loadRuns()">Try again</button>
          </div>
          <div v-else-if="rt.runs.status === 'empty'" class="p-3 text-[.84em] text-text2" data-test="runs-empty">No runs recorded{{ rt.status ? ' with this status' : '' }}{{ rt.workflowId ? ' for this workflow' : '' }}.</div>
          <ul v-else class="flex flex-col">
            <li v-for="r in rt.runs.data.items" :key="r.id">
              <button
                type="button"
                class="flex w-full cursor-pointer flex-col gap-0.5 border-0 border-b border-sep bg-transparent px-3 py-2 text-left text-text hover:bg-hover"
                :class="{ '!bg-accent-soft': rt.runId === r.id }"
                :aria-current="rt.runId === r.id || undefined"
                @click="open(r.id)"
              >
                <span class="flex items-center gap-1.5">
                  <span class="ms text-[16px]" :style="{ color: statusMeta(r.status).c }">{{ statusMeta(r.status).i }}</span>
                  <span class="min-w-0 flex-1 truncate text-[.86em] font-[620]">{{ r.title || r.workflow_id || r.id }}</span>
                  <span class="flex-none text-[.7em] font-semibold" :style="{ color: statusMeta(r.status).c }">{{ runStateLabel(r) }}</span>
                </span>
                <span class="flex flex-wrap gap-x-2 text-[.7em] text-text2">
                  <span>{{ fmtTime(r.created_at) }}</span>
                  <span>{{ aiIndicator(r).label }}</span>
                  <span>AI calls {{ fmtInt(r.ai_calls) }}</span>
                  <span>{{ r.engine }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
        <div v-if="pageInfo" class="flex items-center gap-2 border-t border-sep px-3 py-2 text-[.74em] text-text2">
          <span class="flex-1">{{ pageInfo.from }}–{{ pageInfo.to }} of {{ pageInfo.total }}</span>
          <button class="icon-btn" aria-label="Newer runs" :disabled="!pageInfo.prev" @click="rt.page(-1)"><span class="ms text-[18px]">chevron_left</span></button>
          <button class="icon-btn" aria-label="Older runs" :disabled="!pageInfo.next" @click="rt.page(1)"><span class="ms text-[18px]">chevron_right</span></button>
        </div>
      </section>

      <!-- run -->
      <section v-if="showRun" class="min-h-0 overflow-y-auto [scrollbar-width:thin]" :class="narrow ? 'flex-1' : ''" aria-label="Run">
        <button v-if="narrow" class="chip m-3 mb-0" @click="back"><span class="ms text-[16px]">arrow_back</span>Runs</button>
        <div v-if="!rt.runId" class="p-4 text-[.86em] text-text2">Choose a run to see its steps.</div>
        <RunDetail v-else />
      </section>
    </div>
  </GlassDialog>
</template>
