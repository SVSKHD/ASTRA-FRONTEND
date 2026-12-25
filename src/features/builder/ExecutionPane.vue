<script setup lang="ts">
/**
 * 5. Execution: whether the open proposal is saved and published (or reuses an approved
 * version), and running it through the existing run API. Traces, artifacts and pause / resume /
 * cancel live in the runtime workspace, which this opens.
 */
import { computed, ref, watch } from 'vue'
import { useActions } from '@/features/actions'
import { approvalText, fmtTime, paramsToRows, proposalMeta, rowsToParams, runTarget, type ParamRow } from './format'
import ParamsEditor from './ParamsEditor.vue'
import { useBuilder } from './store'

const b = useBuilder()
const act = useActions()
const p = computed(() => b.prop)
const target = computed(() => (p.value ? runTarget(p.value) : null))
const rows = ref<ParamRow[]>([{ key: '', value: '' }])
// proposed inputs: the matched workflow's run_inputs from the resolution, when Aureon gave them
watch(
  () => target.value?.workflowId + '@' + target.value?.version,
  () => {
    const m = b.req?.resolution.workflows?.find((w) => w.workflow_id === target.value?.workflowId && w.version === target.value?.version)
    const r = paramsToRows(m?.run_inputs)
    rows.value = r.length ? r : [{ key: '', value: '' }]
  },
  { immediate: true },
)
const inputs = computed(() => rowsToParams(rows.value))
const start = () => target.value && b.run(target.value.workflowId, target.value.version, inputs.value.params)
const run = computed(() => b.lastRun)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="!b.req" class="text-[.82em] text-text2">Resolve a requirement and choose a workflow first.</div>
    <div v-else-if="!p" class="text-[.82em] text-text2">No workflow proposal is open. Choose reuse or compose in Discovery.</div>
    <template v-else>
      <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-[.82em]" data-test="save-status">
        <dt class="text-text2">Proposal</dt><dd class="m-0">Revision {{ p.revision }} · {{ p.origin }} · <span :style="{ color: proposalMeta(p.status).c }">{{ proposalMeta(p.status).l }}</span></dd>
        <dt class="text-text2">Saved</dt><dd class="m-0">Yes, as an immutable revision in Aureon ({{ fmtTime(p.created_at) }})</dd>
        <dt class="text-text2">Approval</dt><dd class="m-0">{{ p.origin === 'reuse' ? 'Not needed (reuses an approved version)' : approvalText(p.approval_status) }}</dd>
        <dt class="text-text2">Published</dt><dd class="m-0" data-test="published-version">{{ p.published_workflow_id ? `${p.published_workflow_id} v${p.published_version ?? 'unknown'}` : 'not published' }}</dd>
      </dl>

      <div v-if="!target" class="rounded-r2 bg-fill px-3 py-2.5 text-[.82em] text-text2" data-test="not-runnable">
        Only a published workflow, or a reused approved version, can run. Request approval in Workflow; once it is approved and published it can run here.
      </div>
      <section v-else class="flex flex-col gap-2" aria-label="Run" data-test="run-form">
        <span class="label">Run {{ target.workflowId }} v{{ target.version }} ({{ target.how }})</span>
        <ParamsEditor v-model="rows" label="Run inputs" id-prefix="bld-run" :disabled="b.busy" />
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-primary" :disabled="b.busy" data-test="run" @click="start"><span class="ms text-[18px]">play_arrow</span>Run now</button>
          <button type="button" class="btn btn-quiet" @click="act.openRuntime({ workflowId: target.workflowId })"><span class="ms text-[18px]">device_hub</span>Runs of this workflow</button>
        </div>
      </section>

      <div v-if="run" class="flex flex-col gap-1.5 rounded-r2 bg-fill px-3 py-2.5 text-[.82em]" role="status" data-test="last-run">
        <span class="font-[640]">{{ run.created ? 'Run started' : 'This run was already started (same request)' }} · {{ run.status }}</span>
        <span class="text-text2">{{ run.title }} · {{ run.workflow_id }} v{{ run.workflow_version }} · {{ fmtTime(run.created_at) }}</span>
        <button type="button" class="btn btn-quiet self-start" data-test="open-runtime" @click="act.openRuntime({ runId: run.run_id })"><span class="ms text-[18px]">open_in_new</span>Open in the runtime workspace</button>
        <span class="text-[.72em] text-text3">Trace, artifacts, pause, resume and cancel are there.</span>
      </div>
    </template>
  </div>
</template>
