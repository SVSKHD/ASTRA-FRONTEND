<script setup lang="ts">
/**
 * Fitness settings: units and rest; the optional Fitness AI (consent, each workflow on or off, and
 * every AI call with its purpose, model, tokens and cost); export and delete everything.
 */
import { computed, onMounted, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useFitness } from '../store'
import { fitnessApi } from '../api'
import { AI_WORKFLOWS, type AiInvocation, type AiWorkflow } from '../types'
import { coverage } from '../three/registry'

const ui = useUi()
const s = useSettings()
const fit = useFitness()
const WF: Record<AiWorkflow, { l: string; d: string }> = {
  program_builder: { l: 'Plan builder', d: 'Drafts a routine or program from your goal, days and equipment. You review it; nothing is saved by itself.' },
  session_review: { l: 'Workout review', d: 'Summarises a finished workout against the one before.' },
  weekly_review: { l: 'Weekly summary', d: 'Consistency and recovery notes for a week.' },
  substitution: { l: 'Swap ranking', d: 'Ranks the alternatives Astra already found for an exercise.' },
  progression: { l: 'Next targets', d: 'Suggests a bounded next weight or reps from your last sessions.' },
  voice_interpret: { l: 'Voice fallback', d: 'Only for a spoken command Astra couldn’t understand by itself.' },
}
const ai = computed(() => fit.aiPrefs)
const calls = ref<AiInvocation[]>([])
const callsErr = ref('')
onMounted(async () => {
  try {
    calls.value = (await fitnessApi.aiInvocations()).items
  } catch (e) {
    callsErr.value = (e as Error).message
  }
})
const spent = computed(() => Number(ai.value?.budget.spent_usd ?? 0))
const limit = computed(() => Number(ai.value?.budget.limit_usd ?? 0))
const cov3d = ref<{ catalogue: number; withMovement: number; clips: number } | null>(null)
onMounted(() => coverage(fit.items.filter((i) => !i.custom).map((i) => i.ref.slice(4))).then((c) => (cov3d.value = c), () => {}))
</script>

<template>
  <GlassDialog name="fitSettings" label="Fitness settings" icon="tune" size="M" tall>
    <section class="flex flex-col gap-3">
      <h3 class="label m-0">Units and rest</h3>
      <div class="flex flex-wrap items-center gap-3">
        <span class="min-w-[7em] text-[.92em]">Weight</span>
        <SegmentedControl :model-value="s.s.fitnessUnit" label="Weight unit" small :options="[{ k: 'kg', l: 'kg' }, { k: 'lb', l: 'lb' }]" @update:model-value="(v) => s.set('fitnessUnit', v)" />
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <span class="min-w-[7em] text-[.92em]">Length</span>
        <SegmentedControl :model-value="s.s.fitnessLength" label="Length unit" small :options="[{ k: 'cm', l: 'cm' }, { k: 'in', l: 'in' }]" @update:model-value="(v) => s.set('fitnessLength', v)" />
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <span class="min-w-[7em] text-[.92em]">Default rest</span>
        <SegmentedControl :model-value="s.s.fitnessRest" label="Default rest" small :options="[{ k: 60, l: '60s' }, { k: 90, l: '90s' }, { k: 120, l: '2m' }, { k: 180, l: '3m' }]" @update:model-value="(v) => s.set('fitnessRest', v)" />
      </div>
      <div class="flex items-center gap-3">
        <span class="flex-1 text-[.92em]">Start the rest timer after each set</span>
        <SwitchToggle :model-value="s.s.fitnessAutoRest" label="Start the rest timer after each set" @update:model-value="(v: boolean) => s.set('fitnessAutoRest', v)" />
      </div>
      <div class="flex items-center gap-3">
        <span class="flex-1 text-[.92em]">Keep the screen on during a workout</span>
        <SwitchToggle :model-value="s.s.fitnessAwake" label="Keep the screen on during a workout" @update:model-value="(v: boolean) => s.set('fitnessAwake', v)" />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h3 class="label m-0">3D movements</h3>
      <div class="flex items-center gap-3">
        <span class="flex-1 text-[.92em]">Show 3D movements</span>
        <SwitchToggle :model-value="s.s.fitness3d" label="Show 3D movements" @update:model-value="(v: boolean) => s.set('fitness3d', v)" />
      </div>
      <p v-if="cov3d" class="m-0 text-[.84em] text-text2">
        {{ cov3d.withMovement }} of {{ cov3d.catalogue }} catalogue exercises have a 3D movement ({{ cov3d.clips }} movements; similar exercises share one). The movement each exercise plays is named under the figure. Your own exercises show the muscle map.
      </p>
    </section>

    <section class="flex flex-col gap-3">
      <h3 class="label m-0">Fitness AI (optional)</h3>
      <p v-if="!ai" class="m-0 text-[.86em] text-text2">Not available on this Aureon server.</p>
      <template v-else>
        <p v-if="!ai.enabled_globally" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.86em] text-text2">The Fitness AI is off on this Aureon server (FITNESS_AI_ENABLED). Everything else works without it.</p>
        <p class="m-0 text-[.84em] leading-relaxed text-text2">Calculations, timers, records and voice commands never use AI. These optional workflows send the numbers they need (never names of people, notes or other workspace data) to Claude through Aureon. They suggest; you decide.</p>
        <div class="flex items-center gap-3">
          <span class="flex-1 text-[.92em] font-[600]">Allow sending fitness data to the AI provider</span>
          <SwitchToggle :model-value="ai.consent_external_ai" label="Allow sending fitness data to the AI provider" :disabled="!ai.enabled_globally" @update:model-value="(v: boolean) => fit.setAi({ consent_external_ai: v })" />
        </div>
        <div v-for="w in AI_WORKFLOWS" :key="w" class="flex items-start gap-3 border-t border-sep pt-2.5" :class="{ 'opacity-50': !ai.consent_external_ai || !ai.enabled_globally }">
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="text-[.92em] font-[600]">{{ WF[w].l }}</span>
            <span class="text-[.78em] text-text2">{{ WF[w].d }}</span>
          </div>
          <SwitchToggle :model-value="!!ai.workflows[w]" :label="WF[w].l" :disabled="!ai.consent_external_ai || !ai.enabled_globally" @update:model-value="(v: boolean) => fit.setAi({ workflows: { [w]: v } })" />
        </div>
        <span class="text-[.78em] text-text3">Budget: ${{ spent.toFixed(4) }} of ${{ limit.toFixed(2) }} this month{{ limit === 0 ? ' · set AI_AGENT_BUDGETS_USD.fitness on Aureon to allow calls' : '' }}</span>
      </template>
      <details class="text-[.86em]">
        <summary class="cursor-pointer text-text2">Every AI call ({{ calls.length }})</summary>
        <p v-if="callsErr" class="m-0 py-2 text-text3">{{ callsErr }}</p>
        <p v-else-if="!calls.length" class="m-0 py-2 text-text3">No AI calls yet.</p>
        <div v-for="c in calls" :key="c.id" class="flex flex-col gap-0.5 border-b border-sep py-2">
          <span class="font-[600]">{{ WF[c.workflow]?.l ?? c.workflow }} · <span class="font-normal text-text2">{{ c.outcome ?? 'ok' }}</span></span>
          <span class="text-text2">{{ c.purpose }}</span>
          <span class="text-[.9em] text-text3">{{ c.model }} · {{ c.input_tokens }} in / {{ c.output_tokens }} out · ${{ Number(c.cost_usd).toFixed(5) }}{{ c.created_at ? ' · ' + new Date(c.created_at).toLocaleString() : '' }}{{ c.data_categories?.length ? ' · sent: ' + c.data_categories.join(', ') : '' }}</span>
        </div>
      </details>
    </section>

    <section class="flex flex-col gap-2">
      <h3 class="label m-0">Your data</h3>
      <p class="m-0 text-[.84em] text-text2">Fitness data lives on your Aureon server, only for your account.</p>
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-quiet" @click="fit.exportAll()"><span class="ms text-[18px]">download</span>Export everything</button>
        <button class="btn btn-quiet text-bad" @click="ui.open('fitDeleteAll')"><span class="ms text-[18px]">delete_forever</span>Delete all fitness data</button>
      </div>
    </section>
  </GlassDialog>
</template>
