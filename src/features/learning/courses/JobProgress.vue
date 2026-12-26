<script setup lang="ts">
/**
 * A course-building job as Aureon reports it: each step with its status and detail and, for AI
 * steps, provider, model, the number of calls, tokens, cost and time Aureon recorded. Totals
 * add those up. Nothing here is estimated, and no model reasoning is shown (none is recorded).
 */
import { computed } from 'vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import { useUi } from '@/stores/ui'
import { fmtMs, orbState } from '../activity'
import type { CourseJob } from './types'

const props = defineProps<{ job: CourseJob; validating?: boolean; size?: number }>()
const ui = useUi()
const orb = computed(() => (props.job.status === 'running' || props.validating ? orbState.value : props.job.status === 'failed' ? 'error' : props.job.status === 'cancelled' ? 'idle' : 'completed'))
const TITLE = { plan: 'Designing the syllabus', revise: 'Revising the syllabus', lessons: 'Writing lessons', more: 'Writing more for a lesson' }
const STATE = { running: 'Running on Aureon', needs_approval: 'Waiting for your approval', done: 'Finished', failed: 'Failed', cancelled: 'Stopped by you' }
const totals = computed(() =>
  props.job.steps.reduce(
    (a, s) => ({
      calls: a.calls + (s.ai ? (s.ai.calls ?? 1) : 0),
      i: a.i + (s.ai?.input_tokens ?? 0),
      o: a.o + (s.ai?.output_tokens ?? 0),
      cost: s.ai?.cost_usd != null ? (a.cost ?? 0) + s.ai.cost_usd : a.cost,
      ms: a.ms + (s.ai?.duration_ms ?? 0),
    }),
    { calls: 0, i: 0, o: 0, cost: null as number | null, ms: 0 },
  ),
)
const provider = computed(() => props.job.steps.find((s) => s.ai)?.ai ?? null)
const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)
</script>

<template>
  <section class="job" :aria-label="TITLE[job.kind]" data-course-job :data-status="job.status">
    <div class="flex items-center gap-3">
      <ThinkingOrb :state="orb" :size="size ?? 64" :provider="provider?.provider" label="Course builder activity" :paused="ui.tab !== 'learning'" :interactive="false" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="font-[680]">{{ TITLE[job.kind] }}</span>
        <span class="text-[.8em] text-text3" aria-live="polite">{{ validating ? 'Running the lesson code in the sandbox' : job.cancel_requested && job.status === 'running' ? 'Stopping after the part being written' : STATE[job.status] }}</span>
        <span v-if="provider" class="text-[.76em] text-text3">{{ provider.provider }}, {{ provider.model }}</span>
      </div>
    </div>
    <ol class="steps">
      <li v-for="s in job.steps" :key="s.key" class="step" :class="s.status">
        <span class="dot" aria-hidden="true"><span class="ms text-[15px]">{{ s.status === 'done' ? 'check' : s.status === 'failed' ? 'priority_high' : 'more_horiz' }}</span></span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-[.88em] font-[620]">{{ s.label }} <span class="sr-only">({{ s.status }})</span></span>
          <span v-if="s.detail" class="text-[.8em] text-text2 [overflow-wrap:anywhere]">{{ s.detail }}</span>
          <span v-if="s.ai" class="text-[.74em] text-text3 tabular-nums">
            {{ s.ai.calls ?? 1 }} call{{ (s.ai.calls ?? 1) === 1 ? '' : 's' }}, {{ s.ai.input_tokens ?? '?' }} in / {{ s.ai.output_tokens ?? '?' }} out tokens{{ s.ai.cost_usd != null ? `, ${usd(s.ai.cost_usd)}` : '' }}, {{ fmtMs(s.ai.duration_ms) }}
          </span>
        </span>
      </li>
    </ol>
    <p v-if="job.error" role="alert" class="m-0 text-[.84em] text-bad">{{ job.error === 'budget_exceeded' ? 'The Learning AI budget on Aureon is used up (or not set), so nothing more was sent.' : job.error }}</p>
    <p v-if="totals.calls" class="m-0 text-[.78em] text-text3 tabular-nums" data-job-totals>
      In total: {{ totals.calls }} AI call{{ totals.calls === 1 ? '' : 's' }}, {{ totals.i }} in / {{ totals.o }} out tokens{{ totals.cost != null ? `, ${usd(totals.cost)}` : ', cost not reported' }}, as recorded by Aureon.
    </p>
  </section>
</template>

<style scoped>
.job {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.steps {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0 0 0 2px;
  list-style: none;
}
.step {
  position: relative;
  display: flex;
  gap: 10px;
}
.step:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 10px;
  top: 24px;
  bottom: -8px;
  width: 2px;
  background: color-mix(in srgb, var(--sep) 80%, transparent);
}
.dot {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border-radius: 99px;
  color: #fff;
  background: var(--accent);
}
.step.done .dot {
  background: var(--ok);
}
.step.failed .dot {
  background: var(--bad);
}
.step.running .dot {
  animation: beat 1.2s ease-in-out infinite;
}
@keyframes beat {
  50% {
    opacity: 0.55;
  }
}
@media (prefers-reduced-motion: reduce) {
  .step.running .dot {
    animation: none;
  }
}
</style>
