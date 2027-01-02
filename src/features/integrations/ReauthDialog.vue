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
import { useAuth } from '@/stores/auth'
import { copyText } from '@/lib/clipboard'
import { approvalsService } from '@/services/approvals'
import { useIntegrations, type KeyAction } from './store'

import { useMockAdapters } from '@/api/client'
const isMock = useMockAdapters()
const props = defineProps<{ id?: string; action?: KeyAction }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const auth = useAuth()
const pw = ref('')
const err = ref('')
const busy = ref(false)
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

const pend = computed(() => st.pending ?? (props.id && props.action ? { id: props.id, action: props.action } : null))
const key = computed(() => ws.keys.find((y) => y.id === pend.value?.id))
const verb = computed(() => ({ reveal: 'Show', copy: 'Copy', edit: 'Edit', delete: 'Delete', rotate: 'Rotate' })[pend.value?.action || 'reveal'])
const what = computed(() => verb.value + ' ' + (key.value?.key || '').toLowerCase().split('_').join(' '))
const note = computed(() =>
  pend.value?.action === 'copy'
    ? 'The server checks your password, then the value goes to your clipboard and shows for a minute. It is never stored in the browser; the copy is recorded by key name only.'
    : pend.value?.action === 'reveal'
    ? 'The server checks your password before it shows a credential. The value stays on screen for a minute, is never stored in the browser, and the reveal is recorded by key name only.'
    : pend.value?.action === 'edit'
    ? 'Enter the password you sign in with, not the key. You enter the new value in the next step. The password is sent once and never stored.'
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
  const password = pw.value
  const action = pend.value?.action
  // Copy: start the clipboard write inside this tap (iPhone requires it); the value fills in later
  let give: (v: string) => void = () => {}
  let fail: (e: unknown) => void = () => {}
  if (action === 'copy') {
    const later = new Promise<string>((res, rej) => {
      give = res
      fail = rej
    })
    later.catch(() => {})
    void copyText(later).then((ok) => ok && ui.toast('Copied ' + (key.value?.key ?? 'value'), 'content_copy'))
  }
  try {
    await approvalsService.reauth(password)
  } catch (e) {
    busy.value = false
    err.value = refusal(e, 'That password was not accepted.')
    fail(e)
    return
  }
  // handed to the one change it was asked for, then dropped (never stored)
  pw.value = ''
  busy.value = false
  if (!st.pending && pend.value) st.pending = pend.value
  ui.close('reauth')
  const value = await st.completeReauth(password)
  if (value != null) give(value)
  else fail(new Error('not revealed'))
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
    <!-- its own sign-in form: password managers put your email in the username field here,
         not in the nearest text box on the page (the Keys search) -->
    <form class="flex flex-col" autocomplete="on" @submit.prevent="go">
      <input
        type="email"
        name="username"
        autocomplete="username"
        :value="auth.user.email"
        readonly
        tabindex="-1"
        aria-hidden="true"
        class="sr-only"
      />
      <input
        ref="inp"
        v-model="pw"
        type="password"
        name="password"
        aria-label="Your password"
        :placeholder="isMock ? 'Your password (any 4+ characters in this prototype)' : 'Your password'"
        autocomplete="current-password"
        class="h-10 rounded-r3 border border-sep bg-fill px-3"
        @input="err = ''"
      />
      <!-- Enter / Go on the keyboard submits (a form with two fields needs a submit button) -->
      <button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">Confirm</button>
    </form>
    <span v-if="err" role="alert" class="text-[.82em] text-bad">{{ err }}</span>
    <div class="flex justify-end gap-2">
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="cancel">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" :style="{ opacity: pw && !busy ? 1 : 0.45 }" @click="go">
        {{ verb === 'Show' ? 'Show value' : verb === 'Copy' ? 'Copy value' : verb }}
      </button>
    </div>
  </MiniDialog>
</template>
