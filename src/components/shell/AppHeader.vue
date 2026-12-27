<script setup lang="ts">
import { computed } from 'vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { useAuth } from '@/stores/auth'
import { useStudioGate } from '@/features/studio/gate'
import { useMail } from '@/stores/mail'
import { useConnection } from '@/stores/connection'
import { useBubbles } from '@/features/bubbles/store'
import { aiPending } from '@/features/bubbles/suggestions'
import { occursOn, occurrenceDone } from '@/features/reminders/recurrence'
import { DOW_LONG, MON_LONG, TODAY, fmtDate, parseISO, relDate } from '@/lib/date'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import UserAvatar from './UserAvatar.vue'
import { tabHeader } from './header'
import type { BubbleState } from '@/features/bubbles/types'

const ui = useUi()
const theme = useTheme()
const settings = useSettings()
const ws = useWorkspace()
const auth = useAuth()
const studioGate = useStudioGate()
const mail = useMail()
const conn = useConnection()
const bubbles = useBubbles()
const act = useActions()

const head = computed(() => {
  if (ui.tab === 'todo') {
    const d = parseISO(ui.selDate)
    const r = relDate(ui.selDate)
    return { sub: r === fmtDate(ui.selDate) ? 'Todo' : r, title: `${DOW_LONG[d.getDay()]}, ${d.getDate()} ${MON_LONG[d.getMonth()]}` }
  }
  return tabHeader[ui.tab]
})
const headAnim = computed(() => (theme.motion ? `hdrIn ${(0.3 * theme.motion).toFixed(2)}s ease-out both` : 'none'))

/** Reminders due today or overdue and not done. */
const remBadge = computed(() => {
  if (!settings.s.badge) return 0
  let n = 0
  ws.reminders.forEach((r) => {
    if (r.paused) return
    if (r.rec.freq === 'none') {
      if (!r.done && r.date <= TODAY) n++
    } else if (occursOn(r, TODAY) && !occurrenceDone(r, TODAY)) n++
  })
  return n
})

const bubState = computed<BubbleState>(() => {
  const v = bubbles.voice
  if (v) return settings.s.voiceConn === 'disconnected' ? 'disconnected' : v.st
  if (!settings.s.aiOn) return 'disconnected'
  return ws.tasks.some((t) => aiPending(t)) ? 'suggestion' : 'idle'
})

interface HdrBtn {
  i: string
  l: string
  badge?: string
  run: (e: MouseEvent) => void
}
const all = computed<Record<string, HdrBtn>>(() => {
  const mc = mail.pendingCount
  const cs = conn.summary
  return {
    bubbles: { i: 'cloud', l: 'Bubbles voice assistant', run: () => act.openVoice('expanded', true) },
    rem: { i: 'notifications', l: 'Reminders', badge: remBadge.value ? String(remBadge.value) : '', run: () => act.openReminders() },
    search: { i: 'search', l: 'Search everything', run: () => act.openSearch('') },
    agents: { i: 'smart_toy', l: 'Agents', run: () => act.openAgents() },
    github: { i: 'commit', l: 'GitHub', run: () => act.openGithub() },
    keys: { i: 'key', l: 'Environment keys', run: () => act.openKeys() },
    trade: { i: 'candlestick_chart', l: 'Trading', run: () => act.openTrade() },
    roll: { i: 'calendar_clock', l: 'Carry-over tasks', run: () => act.openRollover() },
    theme: { i: 'palette', l: 'Themes', run: () => act.openTheme() },
    settings: { i: 'settings', l: 'Settings', run: () => act.openSettings(null) },
    mail: { i: 'mail', l: mc ? `Gmail Intelligence · ${mc} to review` : 'Gmail Intelligence', badge: mc ? String(mc) : '', run: () => act.openMail() },
    sync: { i: cs.i, l: 'Connections · ' + cs.l, badge: cs.bad ? '!' : '', run: () => act.openConnections() },
    inbox: { i: 'inbox', l: 'Approval inbox', run: () => act.openInbox() },
    runtime: { i: 'device_hub', l: 'Workflow runtime', run: () => act.openRuntime() },
    builder: { i: 'construction', l: 'Agent Builder', run: () => act.openBuilder() },
    storage: { i: 'hard_drive', l: 'Storage', run: () => act.openStorage() },
    studio: { i: 'movie_edit', l: 'Studio', run: () => act.openStudio() },
    account: { i: 'account_circle', l: 'Account', run: () => act.openAccount() },
  }
})
const ORDER = ['bubbles', 'rem', 'search', 'agents', 'mail', 'sync', 'inbox', 'runtime', 'builder', 'studio', 'storage', 'github', 'keys', 'trade', 'roll', 'theme', 'settings', 'account']
const visible = computed(() => (ui.mobile ? ['bubbles', 'rem', 'account'] : ['bubbles', 'rem', 'search', 'agents', 'mail', 'sync', 'account']))
function more(e: MouseEvent) {
  const A = all.value
  ui.openMenu(
    e,
    ORDER.filter((k) => !visible.value.includes(k) && (k !== 'storage' || auth.isAdmin) && (k !== 'studio' || studioGate.available)).map((k) => ({ icon: A[k].i, label: A[k].l, run: () => A[k].run(e) })),
  )
}
function titleClick() {
  if (ui.tab === 'calendar') act.openDatePicker('calendar')
  else if (ui.tab === 'todo') act.openDatePicker('todo')
}
</script>

<template>
  <header class="flex h-[60px] flex-none items-center gap-2.5">
    <button class="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-px border-0 bg-transparent p-0 text-left" @click="titleClick">
      <span class="text-[.8em] font-medium text-text2">{{ head.sub }}</span>
      <span
        :key="ui.tab + '|' + head.title"
        class="max-w-full truncate text-[1.45em] font-[680] tracking-[-.02em]"
        :style="{ animation: headAnim }"
        >{{ head.title }}</span
      >
    </button>
    <div class="glass flex flex-none items-center gap-0.5 rounded-[26px] p-1">
      <button
        v-for="k in visible"
        :key="k"
        :aria-label="all[k].l"
        :data-tip="all[k].l"
        class="hdr-btn"
        @click="all[k].run($event)"
      >
        <span v-if="k === 'bubbles'" class="flex h-[30px] w-[30px] flex-none items-center justify-center">
          <BubblesMascot :size="30" :state="bubState" :still="bubState === 'idle'" />
        </span>
        <UserAvatar v-else-if="k === 'account'" :size="30" />
        <span v-else class="ms text-[21px]">{{ all[k].i }}</span>
        <span v-if="all[k].badge" class="hdr-badge">{{ all[k].badge }}</span>
      </button>
      <button aria-label="More" data-tip="More" class="hdr-btn" @click="more">
        <span class="ms text-[21px]">more_horiz</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.hdr-btn {
  position: relative;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--text);
  transition: transform 0.15s, background 0.15s;
}
.hdr-btn:hover {
  background: var(--hover);
}
.hdr-btn:active {
  transform: scale(0.9);
}
.hdr-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--bad);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  display: grid;
  place-items: center;
  border: 2px solid var(--bg);
  animation: pop 0.4s;
}
</style>
