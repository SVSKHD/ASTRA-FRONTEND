<script setup lang="ts">
/**
 * One workflow's AI switch. Everyone can read it; only an admin can flip it, and flipping it
 * always goes through the confirm dialog (obsAiPolicy). Turning AI off makes NEW runs
 * Python-only; turning it on never allows more than the workflow version does.
 */
import { computed, onMounted } from 'vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { fmtTime } from '@/features/runtime/format'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { policyEffectText } from './contracts'
import ObsState from './ObsState.vue'
import { useObservatory } from './store'

const props = defineProps<{ workflowId: string }>()
const obs = useObservatory()
const auth = useAuth()
const ui = useUi()
const state = computed(() => obs.policies[props.workflowId] ?? { status: 'idle' as const })
const policy = computed(() => (state.value.status === 'ready' ? state.value.data : null))
onMounted(() => {
  if (state.value.status !== 'ready') void obs.loadPolicy(props.workflowId)
})
/** the switch never changes by itself: it asks, and shows Aureon's answer once confirmed */
const ask = (enable: boolean) => ui.open('obsAiPolicy', { workflowId: props.workflowId, enable })
</script>

<template>
  <div class="flex flex-col gap-1.5 rounded-r2 border border-sep px-3 py-2.5" data-test="ai-policy">
    <ObsState :state="state" what="this workflow’s AI policy" empty="" @retry="obs.loadPolicy(workflowId)">
      <template v-if="policy">
        <div class="flex items-center gap-2">
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-[.86em] font-[620]">AI for new runs of {{ policy.workflow_id }}</span>
            <span class="text-[.76em] text-text2" data-test="policy-effect">{{ policyEffectText(policy) }}</span>
          </span>
          <SwitchToggle
            v-if="auth.isAdmin"
            :model-value="policy.ai_enabled"
            :disabled="obs.policyBusy"
            label="AI allowed for new runs"
            data-test="policy-switch"
            @update:model-value="ask"
          />
          <span v-else class="chip !cursor-default flex-none" data-test="policy-readonly">{{ policy.ai_enabled ? 'AI on' : 'AI off' }}</span>
        </div>
        <span class="text-[.72em] text-text2">
          <template v-if="policy.changed_at">Changed {{ fmtTime(policy.changed_at) }}<template v-if="policy.reason"> · “{{ policy.reason }}”</template></template>
          <template v-else>Never changed: the workflow’s own setting applies.</template>
          <template v-if="!auth.isAdmin"> Only an admin can switch it.</template>
        </span>
      </template>
    </ObsState>
  </div>
</template>
