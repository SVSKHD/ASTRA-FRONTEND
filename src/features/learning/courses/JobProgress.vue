<script setup lang="ts">
/**
 * A course-building job as Aureon reports it: each step with its status and detail, and for AI
 * steps the provider, model and tokens it recorded. Nothing here is estimated.
 */
import { computed } from 'vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import { useUi } from '@/stores/ui'
import { orbState } from '../activity'
import type { CourseJob } from './types'

const props = defineProps<{ job: CourseJob; validating?: boolean }>()
const ui = useUi()
const orb = computed(() => (props.job.status === 'running' || props.validating ? orbState.value : props.job.status === 'failed' ? 'error' : 'completed'))
const TITLE = { plan: 'Designing the syllabus', revise: 'Revising the syllabus', lessons: 'Writing lessons', more: 'Writing more for a lesson' }
const STATE = { running: 'Running on Aureon', needs_approval: 'Waiting for your approval', done: 'Finished', failed: 'Failed' }
const tokens = computed(() =>
  props.job.steps.reduce((a, s) => ({ i: a.i + (s.ai?.input_tokens ?? 0), o: a.o + (s.ai?.output_tokens ?? 0), n: a.n + (s.ai ? 1 : 0) }), { i: 0, o: 0, n: 0 }),
)
const model = computed(() => props.job.steps.find((s) => s.ai)?.ai ?? null)
</script>

<template>
  <section class="job" :aria-label="TITLE[job.kind]" data-course-job :data-status="job.status">
    <div class="flex items-center gap-3">
      <ThinkingOrb :state="orb" :size="40" label="Course builder activity" :paused="ui.tab !== 'learning'" @open="ui.open('learnActivity')" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-[.92em] font-[650]">{{ TITLE[job.kind] }}</span>
        <span class="text-[.76em] text-text3" aria-live="polite">{{ validating ? 'Running the lesson code in the sandbox' : STATE[job.status] }}</span>
      </div>
    </div>
    <ol class="m-0 flex list-none flex-col gap-1 p-0">
      <li v-for="s in job.steps" :key="s.key" class="flex items-start gap-2 text-[.82em]">
        <span class="ms mt-[1px] text-[17px]" :class="s.status === 'done' ? 'text-ok' : s.status === 'failed' ? 'text-bad' : 'text-accent'" :aria-label="s.status">{{ s.status === 'done' ? 'check_circle' : s.status === 'failed' ? 'error' : 'pending' }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="font-[600]">{{ s.label }}</span>
          <span v-if="s.detail" class="text-text2 [overflow-wrap:anywhere]">{{ s.detail }}</span>
          <span v-if="s.ai" class="text-[.9em] text-text3">{{ s.ai.provider }} · {{ s.ai.model }} · {{ s.ai.input_tokens ?? '?' }} in / {{ s.ai.output_tokens ?? '?' }} out tokens</span>
        </span>
      </li>
    </ol>
    <p v-if="job.error" role="alert" class="m-0 text-[.82em] text-bad">{{ job.error === 'budget_exceeded' ? 'The Learning AI budget on Aureon is used up (or not set), so nothing more was sent.' : job.error }}</p>
    <p v-if="tokens.n" class="m-0 text-[.74em] text-text3">AI used: {{ tokens.n }} call{{ tokens.n === 1 ? '' : 's' }}{{ model ? ` to ${model.provider} · ${model.model}` : '' }}, {{ tokens.i }} in / {{ tokens.o }} out tokens, as recorded by Aureon.</p>
  </section>
</template>

<style scoped>
.job {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in oklch, var(--accent) 6%, var(--fill));
}
</style>
