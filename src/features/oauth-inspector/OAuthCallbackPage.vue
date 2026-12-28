<script setup lang="ts">
/**
 * /oauth/callback: a redirect address for any OAuth provider that shows what came back.
 * Signed-in only, and only for a request this session started (binding.ts). Values are masked,
 * kept in memory and cleared after five minutes, on leaving, or on sign-out.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { authorizationUrl, beginRequest, fingerprint, StaleState, stateFor } from './binding'
import { CALLBACK_PATH } from './capture'
import { currentSession, useInspector } from './inspector'
import { stateOf } from './params'

const ui = useUi()
const x = useInspector()
const { phase, params, refused, error, clearAt } = x
const callback = location.origin + CALLBACK_PATH

const shown = reactive(new Set<number>())
const toggle = (id: number) => (shown.has(id) ? shown.delete(id) : shown.add(id))
const mask = () => shown.clear()
const now = ref(Date.now())
watch(phase, () => {
  mask()
  now.value = Date.now()
})
const left = computed(() => {
  const s = Math.max(0, Math.ceil((clearAt.value - now.value) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

async function copy(value: string | Promise<string>, what: string) {
  const ok = await copyText(value)
  ui.toast(ok ? `Copied ${what}` : 'Couldn’t copy on this device', ok ? 'content_copy' : 'error')
  return ok
}

/* ── starting a request ── */
const authUrl = ref('')
const startErr = ref('')
const busy = ref(false)
const NO_SESSION = 'Couldn’t confirm your session with Aureon. Try again.'
async function go() {
  if (busy.value) return
  startErr.value = ''
  try {
    authorizationUrl(authUrl.value, 'check', callback)
  } catch (e) {
    startErr.value = (e as Error).message
    return
  }
  busy.value = true
  try {
    const url = authorizationUrl(authUrl.value, await stateFor(authUrl.value, await currentSession()), callback)
    location.assign(url)
  } catch (e) {
    startErr.value = e instanceof StaleState ? e.message : NO_SESSION
  } finally {
    busy.value = false
  }
}
/* what this page handed out or received, so it can be compared with the tool on the other side */
const describe = async (state: string) => `${state.length} characters, fingerprint ${await fingerprint(state)}`
const issued = ref('')
const received = ref('')
watch(params, async (list) => {
  const s = stateOf(list)
  received.value = s ? await describe(s) : ''
})
async function copyState() {
  startErr.value = ''
  issued.value = ''
  const state = currentSession().then((s) => beginRequest(s))
  state.catch(() => (startErr.value = NO_SESSION))
  if (await copy(state, 'a state value · valid for 10 minutes')) issued.value = await describe(await state)
}

function leave() {
  x.clear()
  location.assign('/')
}
const onVisibility = () => document.hidden && mask()
const title = document.title
let tick: ReturnType<typeof setInterval>
onMounted(() => {
  document.title = 'OAuth callback'
  tick = setInterval(() => (now.value = Date.now()), 1000)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', x.clear)
  void x.check()
})
onBeforeUnmount(() => {
  document.title = title
  clearInterval(tick)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', x.clear)
  x.clear()
})
</script>

<template>
  <div class="mx-auto flex h-full max-w-[900px] flex-col gap-2">
    <header class="flex h-[60px] flex-none items-center gap-2.5">
      <button type="button" class="icon-btn flex-none" aria-label="Back to workspace" data-tip="Back" @click="leave"><span class="ms text-[22px]">arrow_back</span></button>
      <h1 class="m-0 min-w-0 flex-1 truncate text-[1.45em] font-[680] tracking-[-.02em]">OAuth callback</h1>
      <button v-if="phase === 'ready'" type="button" class="btn btn-danger flex-none" data-test="clear" @click="x.clear">Clear now</button>
    </header>

    <main class="glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-r1">
      <ScrollArea content-class="flex flex-col gap-5 p-4 pb-8 md:p-6">
        <p v-if="phase === 'checking'" class="m-0 text-text2" role="status">Checking this response against your session…</p>

        <div v-else-if="phase === 'unchecked'" class="flex flex-col items-start gap-3" role="alert">
          <p class="m-0 text-text2">{{ NO_SESSION }}</p>
          <button type="button" class="btn btn-primary" @click="x.check">Try again</button>
        </div>

        <template v-else-if="phase === 'ready'">
          <div v-if="error" class="flex items-start gap-2.5 rounded-r2 px-3.5 py-3" style="background: color-mix(in oklch, var(--bad) 14%, transparent)" role="alert" data-test="oauth-error">
            <span class="ms text-[20px] text-bad" aria-hidden="true">error</span>
            <div class="flex min-w-0 flex-col gap-1">
              <p class="m-0 break-words font-[650]">The provider returned an error: {{ error.code }}</p>
              <p v-if="error.description" class="m-0 break-words text-[.9em] text-text2">{{ error.description }}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn btn-quiet" data-test="copy-json" @click="copy(x.json(), 'all as JSON')"><span class="ms text-[18px]" aria-hidden="true">data_object</span>Copy all as JSON</button>
            <button type="button" class="btn btn-quiet" data-test="copy-url" @click="copy(x.url(), 'the full callback URL')"><span class="ms text-[18px]" aria-hidden="true">link</span>Copy full callback URL</button>
            <span class="px-1 text-[.82em] tabular-nums text-text2">Clears in {{ left }}</span>
          </div>

          <p v-if="received" class="m-0 text-[.9em] text-text2" data-test="received">State received: <span class="font-mono">{{ received }}</span></p>

          <table class="w-full table-fixed border-collapse text-left text-[.9em]">
            <thead>
              <tr class="border-b border-sep">
                <th scope="col" class="label w-[34%] py-2 pr-3">Parameter</th>
                <th scope="col" class="label py-2 pr-3">Value</th>
                <th scope="col" class="w-[76px] py-2"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in params" :key="p.id" class="border-b border-sep align-top last:border-0" data-test="param">
                <th scope="row" class="py-3 pr-3 font-normal">
                  <span class="block break-words font-mono font-semibold">{{ p.name }}</span>
                  <span class="text-[.84em] text-text3">{{ p.source === 'query' ? 'Query' : 'Fragment' }}</span>
                </th>
                <td class="py-3 pr-3">
                  <template v-if="p.sensitive && p.value && !shown.has(p.id)">
                    <span class="font-mono" aria-label="Hidden value">••••••••</span>
                    <span class="block text-[.84em] text-text3">{{ p.value.length }} characters</span>
                  </template>
                  <span v-else-if="p.value" class="whitespace-pre-wrap font-mono [overflow-wrap:anywhere]">{{ p.value }}</span>
                  <span v-else class="text-text3">Empty</span>
                </td>
                <td class="py-1.5">
                  <div class="flex justify-end">
                    <button v-if="p.sensitive && p.value" type="button" class="icon-btn" :aria-label="`${shown.has(p.id) ? 'Hide' : 'Show'} ${p.name}`" :data-tip="shown.has(p.id) ? 'Hide' : 'Show'" @click="toggle(p.id)">
                      <span class="ms text-[19px]">{{ shown.has(p.id) ? 'visibility_off' : 'visibility' }}</span>
                    </button>
                    <button type="button" class="icon-btn" :aria-label="`Copy value of ${p.name}`" data-tip="Copy value" @click="copy(p.value, p.name)"><span class="ms text-[19px]">content_copy</span></button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-else>
          <p v-if="phase === 'cleared'" class="m-0 text-text2" role="status">Cleared. The response is no longer on this page.</p>
          <div v-if="phase === 'refused'" class="flex items-start gap-2.5 rounded-r2 px-3.5 py-3" style="background: color-mix(in oklch, var(--warn) 14%, transparent)" role="alert" data-test="refused">
            <span class="ms text-[20px] text-warn" aria-hidden="true">gpp_maybe</span>
            <div class="flex min-w-0 flex-col gap-1 text-[.9em]">
              <p class="m-0 font-[650]">This response wasn’t requested by your current session</p>
              <p class="m-0 text-text2">Its state is missing, expired, already used or from another session, so the values were discarded. Start again below.</p>
              <p v-if="refused.error" class="m-0 text-text2">Error code received: <span class="font-mono">{{ refused.error }}</span></p>
              <p v-if="refused.names.length" class="m-0 break-words text-text2">Parameters received: <span class="font-mono">{{ refused.names.join(', ') }}</span></p>
            </div>
          </div>

          <section class="flex flex-col gap-2">
            <h2 class="m-0 text-[1.08em] font-[650]">Callback URL</h2>
            <p class="m-0 text-[.9em] text-text2">Register this exact address with the provider.</p>
            <div class="flex items-center gap-2">
              <code class="min-w-0 flex-1 rounded-r3 bg-fill px-3 py-2.5 font-mono text-[.9em] [overflow-wrap:anywhere]">{{ callback }}</code>
              <button type="button" class="icon-btn flex-none" aria-label="Copy callback URL" data-tip="Copy" @click="copy(callback, 'the callback URL')"><span class="ms text-[19px]">content_copy</span></button>
            </div>
          </section>

          <form class="flex flex-col gap-2" @submit.prevent="go">
            <h2 class="m-0 text-[1.08em] font-[650]">Start a request</h2>
            <p class="m-0 text-[.9em] text-text2">Paste the provider’s authorization URL. A one-time state and this callback URL are filled in, then the provider opens. A link made with the state value you copied here keeps it. You have 10 minutes to finish.</p>
            <label class="label" for="oauth-url">Authorization URL</label>
            <input id="oauth-url" v-model="authUrl" class="field" type="url" inputmode="url" spellcheck="false" placeholder="https://" :aria-invalid="!!startErr" aria-describedby="oauth-err" />
            <p v-if="startErr" id="oauth-err" class="m-0 text-[.88em] text-bad" role="alert">{{ startErr }}</p>
            <div class="mt-1 flex flex-wrap gap-2">
              <button type="submit" class="btn btn-primary" :disabled="busy || !authUrl.trim()">Continue to provider</button>
              <button type="button" class="btn btn-quiet" data-tip="For a request you start somewhere else" @click="copyState">Copy a state value</button>
            </div>
            <p v-if="issued" class="m-0 text-[.88em] text-text2" role="status" data-test="issued">State copied: <span class="font-mono">{{ issued }}</span></p>
          </form>
        </template>
      </ScrollArea>
    </main>
  </div>
</template>
