<script setup lang="ts">
/**
 * One run: state, Python-only / AI indicators, controls, budget, the step DAG, the selected
 * step's details and the live trace. Everything is read from the runtime store.
 */
import { computed } from 'vue'
import { useActions } from '@/features/actions'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { layoutDag } from './dag'
import { aiIndicator, budgetRows, controlsFor, fmtInt, fmtTime, runStateLabel, statusMeta, textOr, UNKNOWN } from './format'
import { useRuntime } from './store'
import StepDag from './StepDag.vue'
import StepPanel from './StepPanel.vue'

const rt = useRuntime()
const ui = useUi()
const auth = useAuth()
const act = useActions()

const run = computed(() => rt.run)
const layout = computed(() => (run.value ? layoutDag(run.value.steps, run.value.edges, rt.graph?.levels) : null))
const controls = computed(() => (run.value ? controlsFor(run.value) : null))
const ai = computed(() => (run.value ? aiIndicator(run.value) : null))
const step = computed(() => run.value?.steps.find((s) => s.key === rt.selectedStep) ?? null)
const meta = computed(() => (run.value ? statusMeta(run.value.status) : null))

const counts = computed(() =>
  Object.entries(run.value?.step_counts ?? {})
    .filter((e): e is [string, number] => typeof e[1] === 'number')
    .map(([k, n]) => ({ k, n, l: statusMeta(k).l })),
)
const budget = computed(() => (run.value ? budgetRows(run.value.budget, run.value.budget_used) : []))

const stepById = computed(() => new Map((run.value?.steps ?? []).map((s) => [s.id, s.key])))
const recent = computed(() => [...rt.events].reverse().slice(0, 80))

const pollText = computed(() => {
  if (!run.value) return ''
  if (rt.terminal) return 'Run ended · live updates stopped'
  if (rt.poll.hidden) return 'Live updates paused while this tab is hidden'
  if (rt.poll.active) return rt.poll.error ? `Retrying · ${rt.poll.error.message}` : 'Live'
  return rt.poll.error ? `Live updates stopped · ${rt.poll.error.message}` : 'Live updates stopped'
})

const pause = () => rt.control('pause')
const resume = () => rt.control('resume')
const cancel = () => ui.open('rtConfirm', { kind: 'cancel' })
const retry = () => ui.open('rtConfirm', { kind: 'retry' })
function reconcile() {
  if (step.value) ui.open('rtConfirm', { kind: 'reconcile', stepId: step.value.id, stepKey: step.value.key })
}
const openApproval = () => act.openInbox()
</script>

<template>
  <div v-if="rt.detail.status === 'loading'" class="p-4 text-[.86em] text-text2">Loading the run…</div>
  <div v-else-if="rt.detail.status === 'error'" class="flex flex-col gap-2 p-4 text-[.86em]" role="alert" data-test="detail-error">
    <span class="font-semibold text-bad">Couldn’t load this run</span>
    <span class="text-text2">{{ rt.detail.message }}</span>
    <button v-if="rt.detail.retryable && rt.runId" class="btn btn-quiet self-start" @click="rt.openRun(rt.runId)">Try again</button>
  </div>
  <div v-else-if="run && layout && controls && ai && meta" class="flex flex-col gap-4 p-4" data-test="run-detail">
    <!-- header -->
    <div class="flex flex-col gap-1.5">
      <div class="flex flex-wrap items-center gap-2">
        <span class="ms text-[22px]" :style="{ color: meta.c }">{{ meta.i }}</span>
        <span class="min-w-0 flex-1 truncate text-[1.05em] font-[680]">{{ run.title || textOr(run.workflow_id) }}</span>
        <span class="text-[.82em] font-semibold" :style="{ color: meta.c }" data-test="run-state">{{ runStateLabel(run) }}</span>
      </div>
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[.74em] text-text2">
        <span>Workflow {{ textOr(run.workflow_id) }} · v{{ run.workflow_version ?? UNKNOWN }}</span>
        <span>Engine {{ run.engine }}</span>
        <span>Started {{ fmtTime(run.created_at) }}</span>
        <span>Finished {{ run.finished_at ? fmtTime(run.finished_at) : rt.terminal ? UNKNOWN : 'not yet' }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="chip !cursor-default" :data-kind="ai.kind" data-test="ai-indicator">
          <span class="ms text-[16px]">{{ ai.kind === 'python-only' ? 'code' : ai.kind === 'ai-assisted' ? 'auto_awesome' : 'help' }}</span>{{ ai.label }}
        </span>
        <span class="chip !cursor-default" data-test="ai-calls">AI calls {{ ai.calls }}</span>
        <span class="chip !cursor-default" data-test="ai-tokens">AI tokens {{ fmtInt(run.ai_tokens) }}</span>
        <span class="ml-auto text-[.72em] text-text2" data-test="poll-state">{{ pollText }}</span>
      </div>
    </div>

    <!-- controls -->
    <div class="flex flex-wrap gap-1.5" data-test="controls">
      <button v-if="!run.paused" class="btn btn-quiet !h-9" :disabled="!controls.pause || rt.busy" data-test="pause" @click="pause">
        <span class="ms text-[18px]">pause</span>Pause
      </button>
      <button v-else class="btn btn-quiet !h-9" :disabled="!controls.resume || rt.busy" data-test="resume" @click="resume">
        <span class="ms text-[18px]">play_arrow</span>Resume
      </button>
      <button class="btn btn-danger !h-9" :disabled="!controls.cancel || rt.busy" data-test="cancel" @click="cancel">
        <span class="ms text-[18px]">stop</span>Cancel…
      </button>
      <button v-if="!controls.sequential" class="btn btn-quiet !h-9" :disabled="!controls.retry || rt.busy" data-test="retry" @click="retry">
        <span class="ms text-[18px]">replay</span>Retry…
      </button>
      <span v-else class="self-center text-[.74em] text-text2" data-test="sequential-note">Sequential run: retry and reconcile aren’t available.</span>
    </div>
    <div v-if="rt.notice" class="flex flex-wrap items-center gap-2 rounded-r2 bg-fill px-3 py-2 text-[.82em]" role="status" data-test="action-notice">
      <span class="min-w-0 flex-1">{{ rt.notice }}</span>
      <button class="chip" @click="rt.notice = null">Dismiss</button>
    </div>
    <div v-if="rt.action?.error" class="flex flex-wrap items-center gap-2 rounded-r2 px-3 py-2 text-[.82em]" style="background: color-mix(in oklch, var(--bad) 12%, transparent)" role="alert" data-test="action-error">
      <span class="min-w-0 flex-1"><b class="capitalize">{{ rt.action.label }}</b> didn’t go through: {{ rt.action.error.message }}</span>
      <button v-if="rt.action.error.retryable" class="chip" :disabled="rt.busy" @click="rt.resend()">Try again</button>
      <button class="chip" @click="rt.dismissAction()">Dismiss</button>
    </div>

    <!-- counts and budget -->
    <div class="grid gap-3" :class="ui.mobile ? 'grid-cols-1' : 'grid-cols-2'">
      <div class="flex flex-col gap-1">
        <span class="label">Steps by status</span>
        <span v-if="!counts.length" class="text-[.8em] text-text2">Aureon reported no step counts.</span>
        <div v-else class="flex flex-wrap gap-1.5">
          <span v-for="c in counts" :key="c.k" class="chip !cursor-default">{{ c.l }} {{ c.n }}</span>
        </div>
      </div>
      <div class="flex flex-col gap-1">
        <span class="label">Budget (used / limit)</span>
        <span v-if="!budget.length" class="text-[.8em] text-text2" data-test="budget-none">{{ controls.sequential ? 'Sequential runs don’t record a budget.' : 'No budget recorded for this run.' }}</span>
        <div v-else class="flex flex-col overflow-hidden rounded-r2 bg-fill text-[.78em]" data-test="budget">
          <div v-for="b in budget" :key="b.label" class="flex gap-2 border-b border-sep px-2.5 py-1 last:border-b-0">
            <span class="flex-1 text-text2">{{ b.label }}</span><span>{{ b.used }} / {{ b.limit }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- DAG -->
    <div class="flex flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span class="label">Steps</span>
        <span class="text-[.7em] text-text3">{{ layout.levels.length }} levels · same row = parallel · top to bottom = sequence<template v-if="layout.source === 'plan'"> · compiled plan</template></span>
      </div>
      <span v-if="layout.cyclic" class="text-[.78em] text-warn" role="alert">Aureon’s edges for this run contain a cycle; the remaining steps are drawn on the last row.</span>
      <span v-if="!run.steps.length" class="text-[.8em] text-text2">This run has no steps recorded.</span>
      <StepDag v-else :layout="layout" :selected="rt.selectedStep" @select="(k) => (rt.selectedStep = rt.selectedStep === k ? null : k)" />
    </div>

    <StepPanel v-if="step" :step="step" :engine="run.engine" :is-admin="auth.isAdmin" :busy="rt.busy" @reconcile="reconcile" @approval="openApproval" />
    <span v-else-if="run.steps.length" class="text-[.78em] text-text2">Select a step to see its plugin, isolation, attempts, timings and resources.</span>

    <!-- trace -->
    <div class="flex flex-col gap-1">
      <span class="label">Trace ({{ rt.events.length }} events)</span>
      <span v-if="!rt.events.length" class="text-[.8em] text-text2">No trace events recorded yet.</span>
      <ol v-else class="flex flex-col overflow-hidden rounded-r2 bg-fill font-mono text-[.7em]" data-test="events">
        <li v-for="e in recent" :key="e.id" class="flex gap-2 border-b border-sep px-2.5 py-1 last:border-b-0">
          <span class="w-[120px] flex-none text-text2">{{ fmtTime(e.created_at) }}</span>
          <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ e.event }}<template v-if="e.step_id"> · {{ stepById.get(e.step_id) ?? e.step_id }}</template></span>
          <span v-if="e.status" class="flex-none text-text2">{{ e.status }}</span>
        </li>
      </ol>
    </div>
  </div>
</template>
