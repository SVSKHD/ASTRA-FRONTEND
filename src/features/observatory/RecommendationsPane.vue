<script setup lang="ts">
/**
 * Aureon's AI recommendations for the period: the rule that fired, its title and detail, and the
 * evidence counts. A recommendation about a workflow opens that workflow's AI switch (admins can
 * flip it, everyone else sees it read-only).
 */
import { ref } from 'vue'
import { fmtInt } from '@/features/runtime/format'
import { useAuth } from '@/stores/auth'
import AiPolicyCard from './AiPolicyCard.vue'
import { costText, recommendationCost, ruleLabel } from './contracts'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const obs = useObservatory()
const auth = useAuth()
const open = ref<Set<string>>(new Set())
const toggle = (k: string) => {
  const n = new Set(open.value)
  if (n.has(k)) n.delete(k)
  else n.add(k)
  open.value = n
}
const keyOf = (i: number, wf: string | null) => `${i}:${wf ?? ''}`
</script>

<template>
  <div class="flex flex-col gap-2" data-test="recommendations">
    <ObsState :state="obs.recommendations" what="recommendations" empty="No recommendations for this period." @retry="obs.loadRecommendations">
      <ul v-if="obs.recommendations.status === 'ready'" class="flex flex-col gap-2">
        <li v-for="(r, i) in obs.recommendations.data" :key="keyOf(i, r.workflow_id)" class="flex flex-col gap-1.5 rounded-r2 bg-fill px-3 py-2.5" :data-rule="r.rule" data-test="recommendation">
          <span class="text-[.7em] font-semibold uppercase tracking-[.04em] text-text2">{{ ruleLabel(r.rule) }}</span>
          <span class="text-[.92em] font-[650]">{{ r.title }}</span>
          <p class="m-0 text-[.82em] leading-snug text-text2 [text-wrap:pretty]">{{ r.detail }}</p>
          <span class="flex flex-wrap gap-x-3 gap-y-0.5 text-[.74em] text-text2" data-test="evidence">
            <span v-if="r.workflow_id">Workflow {{ r.workflow_id }}</span>
            <span v-if="r.purpose">Purpose {{ r.purpose }}</span>
            <span v-if="r.plugin">Plugin {{ r.plugin }}</span>
            <span>{{ fmtInt(r.ai_calls) }} AI calls</span>
            <span>Cost <span class="text-text" data-field="cost">{{ costText(recommendationCost(r)) }}</span></span>
            <span v-if="r.runs != null">{{ fmtInt(r.runs) }} runs</span>
          </span>
          <template v-if="r.workflow_id">
            <button type="button" class="chip self-start" :aria-expanded="open.has(keyOf(i, r.workflow_id))" data-test="policy-open" @click="toggle(keyOf(i, r.workflow_id))">
              <span class="ms text-[16px]">{{ auth.isAdmin ? 'block' : 'visibility' }}</span>{{ auth.isAdmin ? 'Switch AI off for this workflow' : 'Show this workflow’s AI policy' }}
            </button>
            <AiPolicyCard v-if="open.has(keyOf(i, r.workflow_id))" :workflow-id="r.workflow_id" />
          </template>
        </li>
      </ul>
    </ObsState>
  </div>
</template>
