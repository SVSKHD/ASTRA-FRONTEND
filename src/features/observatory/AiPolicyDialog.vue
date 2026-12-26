<script setup lang="ts">
/** Confirm switching a workflow's AI off (or back on), with an optional reason kept by Aureon. Admin only. */
import { ref } from 'vue'
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { policyConfirmText } from './contracts'
import { useObservatory } from './store'

const props = defineProps<{ workflowId: string; enable: boolean }>()
const ui = useUi()
const obs = useObservatory()
const reason = ref('')
obs.policyError = null
const close = () => ui.close('obsAiPolicy')
async function confirm() {
  if (obs.policyBusy) return
  if (await obs.setPolicy(props.workflowId, props.enable, reason.value)) close()
}
</script>

<template>
  <MiniDialog name="obsAiPolicy" :label="enable ? 'Allow AI again?' : 'Switch AI off?'" role="alertdialog">
    <span class="text-[1.05em] font-[680]">{{ enable ? 'Allow AI again' : 'Switch AI off' }} for {{ workflowId }}?</span>
    <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]" data-test="policy-confirm-text">{{ policyConfirmText(enable) }}</span>
    <label class="flex flex-col gap-1.5">
      <span class="text-[.8em] text-text2">Reason (optional, up to 200 characters)</span>
      <input v-model="reason" class="field" maxlength="200" autocomplete="off" data-test="policy-reason" />
    </label>
    <span v-if="obs.policyError" class="text-[.8em] text-bad" role="alert" data-test="policy-error">{{ obs.policyError.message }}</span>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" data-test="dismiss" @click="close">Back</button>
      <button class="btn" :class="enable ? 'btn-primary' : 'btn-danger'" :disabled="obs.policyBusy" data-test="confirm" @click="confirm">
        {{ obs.policyBusy ? 'Saving…' : enable ? 'Allow AI' : 'Switch AI off' }}
      </button>
    </div>
  </MiniDialog>
</template>
