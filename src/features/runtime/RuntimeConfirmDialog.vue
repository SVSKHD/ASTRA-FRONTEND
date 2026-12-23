<script setup lang="ts">
/**
 * Confirmation for the runtime controls that cannot be taken back: cancel a run, retry failed
 * steps (optionally only some), reconcile an uncertain step (admin: done / not done).
 */
import { computed, ref } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import type { ReconcileDecision } from '@/services/runtime.types'
import { useUi } from '@/stores/ui'
import { controlsFor } from './format'
import { useRuntime } from './store'

const props = defineProps<{ kind: 'cancel' | 'retry' | 'reconcile'; stepId?: string; stepKey?: string }>()
const ui = useUi()
const rt = useRuntime()

const reason = ref('')
/** retry: the run's pause state afterwards is chosen here, never inherited (default: runs at once) */
const keepPaused = ref(false)
const wasPaused = computed(() => !!rt.run?.paused)
const note = ref('')
const decision = ref<ReconcileDecision | null>(null)
const retryable = computed(() => (rt.run ? controlsFor(rt.run).retryable : []))
const picked = ref<Set<string>>(new Set(retryable.value.map((s) => s.key)))
const toggle = (k: string, on: boolean) => {
  const n = new Set(picked.value)
  if (on) n.add(k)
  else n.delete(k)
  picked.value = n
}

const title = computed(() => (props.kind === 'cancel' ? 'Cancel this run?' : props.kind === 'retry' ? 'Retry steps?' : `Reconcile ${props.stepKey ?? 'this step'}?`))
const can = computed(() => {
  if (rt.busy || !rt.run) return false
  if (props.kind === 'retry') return picked.value.size > 0
  if (props.kind === 'reconcile') return !!decision.value && !!props.stepId
  return true
})
const close = () => ui.close('rtConfirm')

async function confirm() {
  if (!can.value) return
  let ok = false
  if (props.kind === 'cancel') ok = await rt.control('cancel', reason.value)
  else if (props.kind === 'retry') {
    const keys = [...picked.value]
    // every retryable step picked = let Aureon re-queue all failed, cancelled and uncertain steps
    ok = await rt.retry(
      keys.length === retryable.value.length ? undefined : retryable.value.map((s) => s.key).filter((k) => picked.value.has(k)),
      keepPaused.value,
    )
  } else if (props.stepId && decision.value) ok = await rt.reconcile(props.stepId, decision.value, note.value)
  if (ok) close()
}
</script>

<template>
  <MiniDialog name="rtConfirm" :label="title" role="alertdialog">
    <span class="text-[1.05em] font-[680]">{{ title }}</span>

    <template v-if="kind === 'cancel'">
      <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">Pending steps are cancelled at once and running steps are stopped. Results that arrive late are discarded. This can’t be undone.</span>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Reason (optional, kept in the audit log)</span>
        <input v-model="reason" class="field" maxlength="500" autocomplete="off" data-test="reason" />
      </label>
    </template>

    <template v-else-if="kind === 'retry'">
      <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">Only the chosen failed, cancelled or uncertain steps and the steps skipped or cancelled because of them run again. Steps that succeeded keep their outputs.</span>
      <span v-if="!retryable.length" class="text-[.84em]">There are no failed, cancelled or uncertain steps to retry.</span>
      <div v-else class="flex flex-col gap-2" data-test="retry-steps">
        <CheckBox v-for="s in retryable" :key="s.key" :model-value="picked.has(s.key)" @update:model-value="(v: boolean) => toggle(s.key, v)">
          <span class="text-[.86em]">{{ s.name || s.key }}</span> <span class="font-mono text-[.72em] text-text2">{{ s.key }} · {{ s.status }}</span>
        </CheckBox>
      </div>
      <div v-if="retryable.length" class="flex flex-col gap-1.5 border-t border-line pt-2.5" data-test="retry-pause">
        <CheckBox v-model="keepPaused" data-test="keep-paused">
          <span class="text-[.86em]">Keep the run paused</span>
        </CheckBox>
        <span class="text-[.8em] leading-normal text-text2 [text-wrap:pretty]" data-test="retry-pause-note">
          {{ keepPaused ? 'The steps are queued, but nothing runs until you press Resume.' : 'The steps run right away.' }}
          <template v-if="wasPaused && !keepPaused"> This run was paused when it stopped; retrying does not keep that pause.</template>
        </span>
      </div>
    </template>

    <template v-else>
      <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">Aureon couldn’t tell whether this step’s side effect happened. Check the target system, then record what you found. “Done” keeps the effect and lets dependents run; “Not done” marks it as not applied.</span>
      <div class="flex gap-2" role="radiogroup" aria-label="Outcome">
        <button
          v-for="d in (['done', 'not_done'] as const)"
          :key="d"
          type="button"
          role="radio"
          :aria-checked="decision === d"
          class="btn flex-1"
          :class="decision === d ? 'btn-primary' : 'btn-quiet'"
          :data-test="'decision-' + d"
          @click="decision = d"
        >
          {{ d === 'done' ? 'It happened (done)' : 'It did not happen' }}
        </button>
      </div>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Note (optional, kept in the audit log)</span>
        <input v-model="note" class="field" maxlength="500" autocomplete="off" />
      </label>
    </template>

    <span v-if="rt.action?.error" class="text-[.8em] text-bad" role="alert">{{ rt.action.error.message }}</span>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" data-test="dismiss" @click="close">Back</button>
      <button class="btn" :class="kind === 'cancel' ? 'btn-danger' : 'btn-primary'" :disabled="!can" data-test="confirm" @click="confirm">
        {{ rt.busy ? 'Sending…' : kind === 'cancel' ? 'Cancel run' : kind === 'retry' ? 'Retry' : 'Record outcome' }}
      </button>
    </div>
  </MiniDialog>
</template>
