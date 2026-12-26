<script setup lang="ts">
/**
 * What the orb has been doing: each real request, AI call, voice capture, code run or test check,
 * newest first, with why it ran, whether AI was used, its steps, its duration and (only when the
 * server reported them) provider, model and tokens. Never a guess at model reasoning.
 */
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import { activity, fmtMs, orbState } from '../activity'
import { useLearning } from '../store'

const L = useLearning()
const WORD: Record<string, string> = { completed: 'Done', error: 'Failed' }
const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
</script>

<template>
  <GlassDialog name="learnActivity" label="Learning activity" icon="motion_photos_on" size="M">
    <div class="flex items-center gap-3">
      <ThinkingOrb :state="orbState" :size="72" :interactive="false" label="Learning activity" />
      <p class="m-0 text-[.84em] leading-normal text-text2 [text-wrap:pretty]">
        Everything Learning ran in this session. Scores and schedules are worked out by Aureon from your answers, without AI.
        AI is {{ L.prefs?.ai_enabled ? 'allowed for the mentor and feedback, and each call is listed with its model and tokens.' : 'switched off in Learning settings, so nothing is sent to an AI provider.' }}
      </p>
    </div>
    <p v-if="!activity.list.length" class="m-0 py-6 text-center text-[.86em] text-text3">Nothing has run yet.</p>
    <ol v-else class="m-0 flex list-none flex-col gap-2 p-0">
      <li v-for="e in activity.list" :key="e.id" class="ent">
        <div class="flex items-center gap-2">
          <span class="ms text-[18px]" :class="e.state === 'error' ? 'text-bad' : e.state === 'completed' ? 'text-ok' : 'text-accent'">{{ e.state === 'error' ? 'error' : e.state === 'completed' ? 'check_circle' : 'pending' }}</span>
          <span class="min-w-0 flex-1 truncate text-[.88em] font-[620]">{{ e.label }}</span>
          <span class="text-[.74em] tabular-nums text-text3">{{ e.endedAt ? fmtMs(e.endedAt - e.startedAt) : 'running' }}</span>
        </div>
        <dl class="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[.76em]">
          <dt class="text-text3">Why</dt>
          <dd class="m-0 text-text2">{{ e.reason }}</dd>
          <dt class="text-text3">AI</dt>
          <dd class="m-0 text-text2">{{ e.ai ? [e.provider, e.model].filter(Boolean).join(' · ') || 'used (provider not reported)' : 'not used' }}</dd>
          <template v-if="e.ai">
            <dt class="text-text3">Tokens</dt>
            <dd class="m-0 tabular-nums text-text2">{{ e.tokens ? `${e.tokens.input ?? '?'} in · ${e.tokens.output ?? '?'} out` : 'not reported' }}</dd>
          </template>
          <dt class="text-text3">Status</dt>
          <dd class="m-0" :class="e.state === 'error' ? 'text-bad' : 'text-text2'">{{ WORD[e.state] ?? e.state }}{{ e.error ? `: ${e.error}` : '' }}</dd>
        </dl>
        <ol v-if="e.steps.length" class="m-0 flex list-none flex-col gap-0.5 border-0 border-l border-solid border-sep py-0 pl-3 pr-0 text-[.74em] text-text3">
          <li v-for="(s, i) in e.steps" :key="i"><span class="tabular-nums">{{ time(s.at) }}</span> · {{ s.text }}</li>
        </ol>
      </li>
    </ol>
  </GlassDialog>
</template>

<style scoped>
.ent {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
</style>
