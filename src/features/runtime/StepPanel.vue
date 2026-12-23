<script setup lang="ts">
/** One step's facts, exactly as Aureon reports them; null reads "unknown". */
import { computed } from 'vue'
import type { RuntimeEngine, RuntimeStep } from '@/services/runtime.types'
import { aiIndicator, canReconcile, fmtBytes, fmtInt, fmtMs, fmtTime, skipText, statusMeta, textOr, UNKNOWN } from './format'

const props = withDefaults(defineProps<{ step: RuntimeStep; isAdmin: boolean; busy?: boolean; engine?: RuntimeEngine }>(), { busy: false, engine: 'graph' })
const emit = defineEmits<{ reconcile: []; approval: [id: string] }>()

const meta = computed(() => statusMeta(props.step.status))
const ai = computed(() => aiIndicator({ python_only: props.step.python_only }))
const attempts = computed(() => {
  const s = props.step
  if (s.attempt == null && s.max_attempts == null) return UNKNOWN
  return `${s.attempt ?? UNKNOWN} of ${s.max_attempts ?? UNKNOWN}`
})
const plugin = computed(() => (props.step.plugin_id ? `${props.step.plugin_id}@${props.step.plugin_version ?? UNKNOWN}` : UNKNOWN))
const rows = computed<[string, string][]>(() => {
  const s = props.step
  return [
    ['Plugin', plugin.value],
    ['Isolation', textOr(s.isolation)],
    ['Execution', ai.value.label],
    ['Attempts', attempts.value],
    ['Trigger rule', textOr(s.trigger_rule)],
    ['Depends on', s.depends_on?.length ? s.depends_on.join(', ') : 'nothing'],
    ['Ready', fmtTime(s.ready_at)],
    ['Started', fmtTime(s.started_at)],
    ['Finished', fmtTime(s.finished_at)],
    ['Queue time', fmtMs(s.queue_ms)],
    ['Duration', fmtMs(s.duration_ms)],
    ['CPU time', fmtMs(s.cpu_ms)],
    ['Peak memory', fmtBytes(s.peak_memory_bytes)],
    ['Measured by', textOr(s.resource_source)],
    ['Checkpoint', s.checkpoint_seq == null ? 'none recorded' : 'seq ' + fmtInt(s.checkpoint_seq)],
    ['Execution id', textOr(s.execution_id)],
  ]
})
const skip = computed(() => skipText(props.step.skip_reason))
/** opaque ids (`artifact:<uuid>`), shown as text: Aureon gives no link for them */
const artifacts = computed(() => props.step.artifact_refs ?? [])
const condition = computed(() => (props.step.condition == null ? null : JSON.stringify(props.step.condition)))
</script>

<template>
  <section class="flex flex-col gap-3" aria-label="Step details" data-test="step-panel">
    <div class="flex items-center gap-2">
      <span class="ms text-[22px]" :style="{ color: meta.c }">{{ meta.i }}</span>
      <div class="flex min-w-0 flex-col">
        <span class="truncate font-[680]">{{ step.name || step.key }}</span>
        <span class="truncate font-mono text-[.72em] text-text2">{{ step.key }}<template v-if="step.parent_key"> · iteration of {{ step.parent_key }}</template></span>
      </div>
      <span class="ml-auto flex-none text-[.8em] font-semibold" :style="{ color: meta.c }">{{ meta.l }}</span>
    </div>

    <div v-if="step.error_code" class="rounded-r2 px-3 py-2 text-[.82em]" style="background: color-mix(in oklch, var(--bad) 12%, transparent)" data-test="step-error">
      <span class="font-semibold text-bad">Error</span> <code class="font-mono">{{ step.error_code }}</code>
    </div>
    <div v-if="skip" class="rounded-r2 bg-fill px-3 py-2 text-[.82em]" data-test="skip-reason">
      <span class="font-semibold">Skipped:</span> {{ skip }}
    </div>
    <div v-if="step.status === 'uncertain'" class="flex flex-col gap-2 rounded-r2 px-3 py-2 text-[.82em]" style="background: color-mix(in oklch, var(--warn) 14%, transparent)">
      <span>Aureon can’t tell whether this step’s side effect happened. Its dependents wait until someone reconciles it.</span>
      <button v-if="canReconcile(step, isAdmin, engine)" class="btn btn-quiet !h-8 self-start !text-[.9em]" :disabled="busy" data-test="reconcile" @click="emit('reconcile')">Reconcile…</button>
      <span v-else-if="engine === 'sequential'" class="text-text2">Sequential runs can’t be reconciled.</span>
      <span v-else class="text-text2">Only an admin can reconcile it.</span>
    </div>
    <div v-if="step.approval_request_id" class="flex flex-wrap items-center gap-2 rounded-r2 bg-fill px-3 py-2 text-[.82em]">
      <span class="ms text-[18px] text-warn">approval</span>
      <span class="min-w-0 flex-1">Approval request <code class="font-mono [overflow-wrap:anywhere]">{{ step.approval_request_id }}</code></span>
      <button class="chip" data-test="approval" @click="emit('approval', step.approval_request_id ?? '')">Open approvals</button>
    </div>

    <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
      <div v-for="[k, v] in rows" :key="k" class="flex gap-2.5 border-b border-sep px-2.5 py-1.5 text-[.8em] last:border-b-0">
        <span class="w-[96px] flex-none text-text2">{{ k }}</span>
        <span class="min-w-0 flex-1 [overflow-wrap:anywhere]" :class="{ 'text-text3': v === UNKNOWN }" :data-field="k">{{ v }}</span>
      </div>
    </div>

    <div v-if="condition" class="flex flex-col gap-1">
      <span class="label">Condition (display only)</span>
      <code class="rounded-r3 bg-fill px-2.5 py-1.5 font-mono text-[.72em] [overflow-wrap:anywhere]">{{ condition }}</code>
    </div>
    <div class="flex flex-col gap-1">
      <span class="label">Artifacts</span>
      <span v-if="!artifacts.length" class="text-[.8em] text-text2">No artifacts recorded for this step.</span>
      <ul v-else class="flex flex-col gap-1" data-test="artifacts">
        <li v-for="(a, i) in artifacts" :key="i" class="select-all font-mono text-[.74em] [overflow-wrap:anywhere]">{{ a }}</li>
      </ul>
    </div>
  </section>
</template>
