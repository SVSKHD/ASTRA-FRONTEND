<script setup lang="ts">
import { refusal } from '@/services/approvals'
/**
 * Password check before a credential is shown or changed. The password lives
 * only in this component and is sent once to Aureon's re-auth endpoint (the mock
 * accepts any 4+ characters); on success the pending action in the
 * integrations store runs.
 */
import { computed, onMounted, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { approvalsService } from '@/services/approvals'
import { useIntegrations, type KeyAction } from './store'

const props = defineProps<{ id?: string; action?: KeyAction }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const pw = ref('')
const err = ref('')
const busy = ref(false)
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

const pend = computed(() => st.pending ?? (props.id && props.action ? { id: props.id, action: props.action } : null))
const key = computed(() => ws.keys.find((y) => y.id === pend.value?.id))
const verb = computed(() => ({ reveal: 'Show', edit: 'Edit', delete: 'Delete', rotate: 'Rotate' })[pend.value?.action || 'reveal'])
const what = computed(() => verb.value + ' ' + (key.value?.key || '').toLowerCase().split('_').join(' '))
const note = computed(() =>
  pend.value?.action === 'reveal'
    ? 'The server checks your password before it shows a credential. The value stays on screen for a minute, is never stored in the browser, and the reveal is recorded by key name only.'
    : 'The server checks your password before it changes a credential. It is sent once with this change and never stored.',
)

function cancel() {
  pw.value = ''
  st.pending = null
  ui.close('reauth')
}
async function go() {
  if (busy.value) return
  if (!pw.value || pw.value.length < 4) {
    err.value = 'That password was not accepted.'
    return
  }
  busy.value = true
  try {
    await approvalsService.reauth(pw.value)
  } catch (e) {
    busy.value = false
    err.value = refusal(e, 'That password was not accepted.')
    return
  }
  // handed to the one change it was asked for, then dropped (never stored)
  const password = pw.value
  pw.value = ''
  busy.value = false
  if (!st.pending && pend.value) st.pending = pend.value
  ui.close('reauth')
  void st.completeReauth(password)
}
</script>

<template>
  <MiniDialog name="reauth" label="Confirm it’s you" :width="400">
    <div class="flex items-center gap-2.5">
      <span class="ms text-[24px] text-accent">shield_person</span>
      <span class="text-[1.05em] font-[680]">Confirm it’s you</span>
    </div>
    <div v-if="key" class="flex flex-col gap-0.5">
      <span class="font-semibold">{{ what }}</span>
      <code class="font-mono text-[.78em] text-text2">{{ key.key }}</code>
    </div>
    <div v-if="key?.env === 'production'" class="flex gap-2 rounded-r3 px-2.5 py-2 text-[.8em]" style="background: color-mix(in oklch, var(--bad) 12%, transparent)">
      <span class="ms text-[17px] text-bad">warning</span>This is a production credential.
    </div>
    <p class="m-0 text-[.84em] leading-normal text-text2">{{ note }}</p>
    <input
      ref="inp"
      v-model="pw"
      type="password"
      aria-label="Your password"
      placeholder="Your password (any 4+ characters in this prototype)"
      autocomplete="current-password"
      class="h-10 rounded-r3 border border-sep bg-fill px-3"
      @input="err = ''"
      @keydown.enter.prevent="go"
    />
    <span v-if="err" role="alert" class="text-[.82em] text-bad">{{ err }}</span>
    <div class="flex justify-end gap-2">
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="cancel">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" :style="{ opacity: pw && !busy ? 1 : 0.45 }" @click="go">
        {{ verb === 'Show' ? 'Show value' : verb }}
      </button>
    </div>
  </MiniDialog>
</template>
