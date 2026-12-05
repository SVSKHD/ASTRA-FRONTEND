<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/** Account: active sessions (Aureon /auth/sessions), connected accounts and security settings. */
import { computed, onMounted } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import UserAvatar from '@/components/shell/UserAvatar.vue'
import { useActions } from '@/features/actions'
import { useAuth } from '@/stores/auth'
import { useMail } from '@/stores/mail'
import { useUi } from '@/stores/ui'
import type { SessionInfo } from '@/types'
import { useV4 } from './store'

const ui = useUi()
const auth = useAuth()
const mailStore = useMail()
const v4 = useV4()
const actions = useActions()

onMounted(() => {
  v4.acctAll = false
  auth.loadSessions().catch(() => ui.toast('Couldn’t load your sessions · try again in a moment', 'cloud_off'))
})

async function revoke(x: SessionInfo) {
  try {
    await auth.revokeSession(x.id)
    ui.toast('Signed out ' + x.ua, 'logout')
  } catch {
    ui.toast('Couldn’t sign out that session', 'error')
  }
}
function signOutAll() {
  if (!v4.acctAll) {
    v4.acctAll = true
    return
  }
  v4.acctAll = false
  auth.signOut(true)
}

const conns = computed(() => {
  const ma = mailStore.mail.accts
  return [
    {
      key: 'gh', i: 'commit', l: 'GitHub', sub: 'GitHub App · through Aureon', st: 'Connected', dot: 'var(--ok)', act: 'Manage',
      run: () => (ui.close('acct'), actions.openGithub()),
    },
    {
      key: 'gm', i: 'mail', l: 'Gmail', sub: ma.length ? ma.map((a) => a.email).join(', ') + ' · read-only' : 'Not connected', st: 'Proposed', dot: 'var(--warn)', act: 'Open',
      run: () => {
        ui.close('acct')
        mailStore.mail.tab = 'acct'
        actions.openMail()
      },
    },
    { key: 'gc', i: 'calendar_month', l: 'Google Calendar', sub: 'Needs Google sign-in in Aureon', st: 'Not available', dot: 'var(--text3)', act: '', run: null },
    {
      key: 'dh', i: 'candlestick_chart', l: 'Trading · Dhan', sub: 'Uses this Aureon session', st: 'Connected', dot: 'var(--ok)', act: 'Open',
      run: () => (ui.close('acct'), actions.openTrade()),
    },
  ]
})
const sec = [
  { key: 'pw', i: 'password', l: 'Password', sub: 'Changed on the server by the operator command', pill: 'Aureon', pc: 'var(--ok)' },
  { key: 'ra', i: 'shield_person', l: 'Confirm before sensitive actions', sub: 'Keys and approvals ask for your password again', pill: 'On', pc: 'var(--ok)' },
  { key: 'mfa', i: 'pin', l: 'Two-step verification', sub: 'Authenticator codes at sign-in', pill: 'Proposed', pc: 'var(--warn)' },
  { key: 'pk', i: 'passkey', l: 'Passkeys', sub: 'Face ID, Touch ID or a security key', pill: 'Proposed', pc: 'var(--warn)' },
  { key: 'sw', i: 'switch_account', l: 'Switch account', sub: 'Aureon has one owner account today', pill: 'Proposed', pc: 'var(--warn)' },
]
function previewExpiry() {
  ui.close('acct')
  auth.expire()
}
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog name="acct" label="Account" size="M" max-width="560px" tall body-class="flex flex-col gap-4 px-4 pb-[18px] pt-3.5">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-3.5 border-b border-sep pb-3.5 pl-[18px] pr-3 pt-[18px]">
        <UserAvatar :size="56" />
        <div class="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span class="truncate text-[1.08em] font-[680]">{{ auth.user.email }}</span>
          <span class="flex flex-wrap items-center gap-1.5 text-[.76em] text-text2">
            <span class="grid h-5 place-items-center rounded-[10px] bg-accent-soft px-2 font-[650] text-text">{{ auth.user.role }}</span>Last sign-in {{ auth.user.last }}
          </span>
        </div>
        <button aria-label="Close" data-tip="Close" class="acct-close" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div class="flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-2 px-1">
        <span class="text-[.8em] font-[650] text-text2">Active sessions</span>
        <button
          class="h-7 cursor-pointer whitespace-nowrap rounded-[14px] border-0 px-3 text-[.76em] font-[650]"
          :style="{ background: v4.acctAll ? 'var(--bad)' : 'var(--fill)', color: v4.acctAll ? '#fff' : 'var(--bad)' }"
          @click="signOutAll"
        >
          {{ v4.acctAll ? 'Tap again to sign out everywhere' : 'Sign out everywhere' }}
        </button>
      </div>
      <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <div v-for="x in auth.sessions" :key="x.id" class="flex items-center gap-3 border-b border-sep px-3 py-2.5">
          <span class="ms text-[22px] text-text2">{{ x.i }}</span>
          <div class="flex min-w-0 flex-1 flex-col gap-px">
            <span class="flex items-center gap-1.5 text-[.9em] font-semibold">
              {{ x.ua }}
              <span v-if="x.cur" class="grid h-[18px] place-items-center rounded-[9px] px-[7px] text-[.72em] font-[650]" style="background: color-mix(in oklch, var(--ok) 20%, transparent)">This device</span>
            </span>
            <span class="text-[.74em] text-text2">{{ x.ip }} · Signed in {{ x.created }} · {{ x.exp }}</span>
          </div>
          <button v-if="!x.cur" class="acct-btn whitespace-nowrap" @click="revoke(x)">Sign out</button>
        </div>
      </div>
      <span class="px-1 text-[.72em] text-text2">From GET /api/auth/sessions. Signing out one session uses DELETE /api/auth/sessions/{id}.</span>
    </div>

    <div class="flex flex-col gap-1.5">
      <span class="px-1 text-[.8em] font-[650] text-text2">Connected accounts</span>
      <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <div v-for="c in conns" :key="c.key" class="flex items-center gap-3 border-b border-sep px-3 py-2.5">
          <span class="ms text-[22px] text-text2">{{ c.i }}</span>
          <div class="flex min-w-0 flex-1 flex-col gap-px">
            <span class="text-[.9em] font-semibold">{{ c.l }}</span>
            <span class="truncate text-[.74em] text-text2">{{ c.sub }}</span>
          </div>
          <span class="flex items-center gap-[5px] whitespace-nowrap text-[.74em] text-text2">
            <span class="h-[7px] w-[7px] rounded-full" :style="{ background: c.dot }" />{{ c.st }}
          </span>
          <button v-if="c.run" class="acct-btn" @click="c.run()">{{ c.act }}</button>
        </div>
      </div>
    </div>

    <div class="flex flex-col gap-1.5">
      <span class="px-1 text-[.8em] font-[650] text-text2">Security</span>
      <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <div v-for="c in sec" :key="c.key" class="flex items-center gap-3 border-b border-sep px-3 py-2.5">
          <span class="ms text-[22px] text-text2">{{ c.i }}</span>
          <div class="flex min-w-0 flex-1 flex-col gap-px">
            <span class="text-[.9em] font-semibold">{{ c.l }}</span>
            <span class="text-[.74em] text-text2">{{ c.sub }}</span>
          </div>
          <span class="grid h-[22px] place-items-center whitespace-nowrap rounded-[11px] border px-[9px] text-[.72em] font-[650]" :style="{ borderColor: c.pc }">{{ c.pill }}</span>
        </div>
      </div>
    </div>

    <template #footer>
      <span v-if="!isMock" />
      <button v-if="isMock" class="flex cursor-pointer items-center gap-[5px] border-0 bg-transparent p-0 text-[.8em] text-text2" @click="previewExpiry">
        <span class="ms text-[16px]">timer_off</span>Preview session expiry
      </button>
      <button class="flex h-10 cursor-pointer items-center gap-1.5 rounded-[20px] border-0 bg-fill px-[18px] font-[650] text-bad" @click="auth.signOut()">
        <span class="ms text-[19px]">logout</span>Sign out
      </button>
    </template>
  </GlassDialog>
</template>

<style scoped>
.acct-close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.acct-close:hover {
  background: var(--hover);
}
.acct-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 15px;
  border: 0;
  background: var(--glass-strong);
  color: var(--text);
  font-size: 0.78em;
  font-weight: 600;
  cursor: pointer;
}
</style>
