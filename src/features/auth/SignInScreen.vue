<script setup lang="ts">
/**
 * Sign-in, session expiry, rate limit, offline, password help and signed-out
 * screens. Bubbles reacts only to which field has focus and the request phase;
 * the password lives in this component's local state and goes straight to the
 * auth service on submit.
 */
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useMockAdapters } from '@/api/client'
/** prototype state preview is a development aid only */
const isMock = useMockAdapters()
import type { BubbleState } from '@/features/bubbles/types'

const auth = useAuth()
const ui = useUi()
const pw = ref('')
const showPw = ref(false)

const exp = computed(() => auth.from === 'expired')
const ph = computed(() => auth.ph!)
const base = computed(() => (ph.value === 'busy' || ph.value === 'ok' ? auth.base : ph.value))
const busy = computed(() => ph.value === 'busy' || ph.value === 'ok')
const form = computed(() => base.value === 'signin' || base.value === 'expired')

const mood = computed<BubbleState>(() => {
  const p = ph.value
  if (p === 'busy') return 'thinking'
  if (p === 'ok') return 'happy'
  if (p === 'locked') return 'concerned'
  if (p === 'offline') return 'disconnected'
  if (p === 'out') return 'sleeping'
  if (p === 'recover') return 'listening'
  if (auth.focus === 'pw') return 'shy'
  if (auth.focus === 'email') return 'listening'
  if (auth.err) return 'concerned'
  if (p === 'expired') return 'awaiting'
  return auth.hello ? 'happy' : 'idle'
})
const say = computed(() => {
  const st = mood.value
  const p = ph.value
  const m: Partial<Record<BubbleState, string>> = {
    thinking: 'Checking with Aureon…',
    happy: p === 'ok' ? 'Yay, you’re in!' : 'Hi! Good to see you again.',
    concerned: p === 'locked' ? 'Let’s take a short break and try again soon.' : 'Hmm, that didn’t match. Try once more?',
    disconnected: 'I can’t reach the server right now.',
    sleeping: 'Bye for now. See you soon!',
    listening: p === 'recover' ? 'No worries, here’s how to get back in.' : 'I’m listening…',
    shy: 'I’m not looking. Promise.',
    awaiting: 'You were away a while. Sign in and we’ll pick up where you left off.',
    idle: 'Ready when you are.',
  }
  return m[st]
})
const COPY: Record<string, [string, string]> = {
  signin: ['Welcome back', 'Sign in to your Aureon workspace.'],
  expired: ['Your session ended', 'Sign in again to carry on. Your open dialogs and drafts stay on this screen.'],
  locked: ['Too many attempts', 'Aureon paused sign-in for this email from this network. Try again in about 5 minutes.'],
  offline: ['Can’t reach Aureon', 'The server didn’t answer. Check your connection or Tailscale, then try again.'],
  recover: ['Reset your password', 'Aureon doesn’t send reset emails yet. The owner’s password is reset on the server with this command, which also signs out every session.'],
  out: ['Signed out', 'This device no longer holds your workspace data.'],
}
const title = computed(() => (ph.value === 'ok' ? (exp.value ? 'Signed in again' : 'You’re in') : (COPY[base.value] || COPY.signin)[0]))
const sub = computed(() => (ph.value === 'ok' ? (exp.value ? 'Returning you to your workspace…' : 'Opening your workspace…') : (COPY[base.value] || COPY.signin)[1]))
const btnL = computed(() => (ph.value === 'busy' ? 'Signing in…' : ph.value === 'ok' ? 'Signed in' : exp.value ? 'Sign in again' : 'Sign in'))

const OTHERS = [
  { i: 'account_circle', l: 'Continue with Google', sub: 'Aureon has no Google sign-in' },
  { i: 'passkey', l: 'Use a passkey', sub: 'Not supported by Aureon yet' },
  { i: 'pin', l: 'Two-step code', sub: 'Not supported by Aureon yet' },
  { i: 'person_add', l: 'Create an account', sub: 'Owner accounts are created by the operator' },
]

const back = () => auth.set({ ph: 'signin', err: '', from: null })
const acts = computed(() => {
  const b = base.value
  if (b === 'locked' || b === 'recover') return [{ l: 'Back to sign in', run: back, pri: true }]
  if (b === 'offline')
    return [
      {
        l: 'Try again',
        pri: true,
        run: () => {
          auth.set({ ph: 'busy' })
          setTimeout(() => auth.set({ ph: 'signin' }), 900)
        },
      },
    ]
  if (b === 'out')
    return [
      {
        l: 'Sign in again',
        pri: true,
        run: () => {
          auth.set({ ph: 'signin', hello: true })
          setTimeout(() => auth.set({ hello: false }), 2400)
        },
      },
    ]
  return []
})

async function submit() {
  const p = pw.value
  pw.value = ''
  await auth.signIn(p)
}

/** Prototype-only: jump to any state for review. */
function preview(e: MouseEvent) {
  const S = (p: Parameters<typeof auth.set>[0]) => () => auth.set({ err: '', from: null, hello: false, ...p })
  ui.openMenu(e, [
    { icon: 'waving_hand', label: 'Welcome', run: S({ ph: 'signin', hello: true }) },
    { icon: 'error', label: 'Wrong password', run: S({ ph: 'signin', err: 'That email and password don’t match.' }) },
    { icon: 'lock_clock', label: 'Too many attempts', run: S({ ph: 'locked' }) },
    { icon: 'cloud_off', label: 'Connection unavailable', run: S({ ph: 'offline' }) },
    { icon: 'key', label: 'Forgot password', run: S({ ph: 'recover' }) },
    { icon: 'bedtime', label: 'Signed out', run: S({ ph: 'out' }) },
  ])
}

onMounted(() => setTimeout(() => auth.hello && auth.set({ hello: false }), 2800))
</script>

<template>
  <div
    data-screen-label="Sign in"
    class="absolute inset-0 z-[420] flex flex-col items-center overflow-y-auto px-4 py-6 [scrollbar-width:none]"
    :style="{
      background: exp ? 'rgba(6,8,18,.42)' : 'transparent',
      backdropFilter: exp ? 'blur(10px)' : 'none',
      WebkitBackdropFilter: exp ? 'blur(10px)' : 'none',
      opacity: auth.leaving ? 0 : 1,
      transition: 'opacity .6s ease',
      animation: 'fadeIn .5s',
    }"
  >
    <div class="my-auto flex w-[min(400px,100%)] flex-col items-center gap-3.5">
      <div class="flex flex-col items-center gap-1.5">
        <div class="grid h-[124px] w-[150px] place-items-center"><BubblesMascot :size="132" :state="mood" /></div>
        <div
          aria-live="polite"
          class="w-max max-w-[min(320px,86vw)] rounded-2xl border border-line bg-glass px-3.5 py-2 text-center text-[.88em] shadow-hl [text-wrap:pretty]"
          style="backdrop-filter: var(--glass-filter); -webkit-backdrop-filter: var(--glass-filter)"
        >
          {{ say }}
        </div>
      </div>

      <div
        role="dialog"
        :aria-label="title"
        class="glass-strong flex w-full flex-col gap-3.5 rounded-[28px] px-[22px] pb-5 pt-6"
        style="animation: dlgIn 0.5s cubic-bezier(0.2, 0.9, 0.25, 1.2)"
      >
        <div class="flex flex-col gap-1">
          <span class="text-[1.5em] font-bold tracking-[-.02em]">{{ title }}</span>
          <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">{{ sub }}</span>
        </div>

        <template v-if="form">
          <form class="m-0 flex flex-col gap-2.5" @submit.prevent="submit">
            <label class="flex flex-col gap-[5px]">
              <span class="label">Email</span>
              <input
                v-model="auth.email"
                type="email"
                autocomplete="username"
                :disabled="busy"
                class="h-[46px] rounded-[14px] border border-sep bg-fill px-3.5"
                @input="auth.set({ err: '' })"
                @focus="auth.set({ focus: 'email', hello: false })"
                @blur="auth.set({ focus: null })"
              />
            </label>
            <label class="flex flex-col gap-[5px]">
              <span class="label">Password</span>
              <span class="relative flex">
                <input
                  v-model="pw"
                  :type="showPw ? 'text' : 'password'"
                  autocomplete="current-password"
                  placeholder="Your password"
                  :disabled="busy"
                  class="h-[46px] min-w-0 flex-1 rounded-[14px] border border-sep bg-fill pl-3.5 pr-12"
                  @input="auth.set({ err: '' })"
                  @focus="auth.set({ focus: 'pw', hello: false })"
                  @blur="auth.set({ focus: null })"
                />
                <button
                  type="button"
                  :aria-label="showPw ? 'Hide password' : 'Show password'"
                  class="absolute right-1 top-1 grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text2"
                  @click="showPw = !showPw"
                >
                  <span class="ms text-[20px]">{{ showPw ? 'visibility_off' : 'visibility' }}</span>
                </button>
              </span>
            </label>
            <span v-if="auth.err" role="alert" class="flex items-center gap-1.5 text-[.84em] text-bad">
              <span class="ms text-[17px]">error</span>{{ auth.err }}
            </span>
            <button
              type="submit"
              :disabled="busy"
              class="mt-1 flex h-12 cursor-pointer items-center justify-center gap-2 rounded-3xl border-0 bg-accent text-[1em] font-[650] text-on-accent active:scale-[.98]"
              style="box-shadow: var(--hl), 0 4px 12px var(--accent-soft)"
            >
              <span v-if="ph === 'ok'" class="ms text-[20px]">check_circle</span>{{ btnL }}
            </button>
          </form>
          <div v-if="!exp" class="flex flex-wrap items-center justify-between gap-2 text-[.84em]">
            <button class="cursor-pointer border-0 bg-transparent py-1.5 text-accent" @click="auth.set({ ph: 'recover', err: '' })">Forgot password?</button>
            <button
              :aria-expanded="auth.others"
              class="flex cursor-pointer items-center gap-0.5 border-0 bg-transparent py-1.5 text-text2"
              @click="auth.set({ others: !auth.others })"
            >
              Other ways to sign in<span class="ms text-[18px]">{{ auth.others ? 'expand_less' : 'expand_more' }}</span>
            </button>
          </div>
          <div v-if="auth.others && !exp" class="flex flex-col overflow-hidden rounded-r2 bg-fill" style="animation: upIn 0.2s">
            <div v-for="o in OTHERS" :key="o.l" aria-disabled="true" class="flex items-center gap-2.5 border-b border-sep px-3 py-2.5">
              <span class="ms text-[20px] text-text3">{{ o.i }}</span>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="text-[.88em] font-[550] text-text2">{{ o.l }}</span>
                <span class="text-[.74em] text-text3">{{ o.sub }}</span>
              </div>
              <span class="grid h-[22px] flex-none place-items-center rounded-[11px] border border-warn px-2 text-[.7em] font-[650]">Proposed</span>
            </div>
          </div>
        </template>

        <template v-else>
          <template v-if="base === 'recover'">
            <code class="block rounded-r3 bg-fill px-3 py-2.5 font-mono text-[.78em] leading-normal [overflow-wrap:anywhere]"
              >python -m app.auth.reset_password --email you@example.com</code
            >
            <span class="flex items-center gap-1.5 text-[.78em] text-text2">
              <span class="h-[7px] w-[7px] flex-none rounded-full bg-warn" />Self-service reset by email is proposed, not built.
            </span>
          </template>
          <div class="flex flex-wrap justify-end gap-2">
            <button
              v-for="x in acts"
              :key="x.l"
              class="h-11 cursor-pointer rounded-[22px] border-0 px-5 font-[650]"
              :style="{ background: x.pri ? 'var(--accent)' : 'var(--fill)', color: x.pri ? 'var(--on-accent)' : 'var(--text)' }"
              @click="x.run"
            >
              {{ x.l }}
            </button>
          </div>
        </template>
      </div>

      <div class="flex flex-col items-center gap-2">
        <span class="flex items-center gap-1.5 text-[.76em] text-text2"><span class="ms text-[15px]">lock</span>Secure session · HttpOnly cookie · CSRF-protected</span>
        <button
          v-if="isMock"
          class="flex h-[30px] cursor-pointer items-center gap-1.5 rounded-[15px] border border-dashed border-line bg-glass px-3 text-[.74em] text-text2"
          @click="preview"
        >
          <span class="ms text-[15px]">tune</span>Prototype · any password works, “wrong” fails · Preview a state
        </button>
      </div>
    </div>
  </div>
</template>
