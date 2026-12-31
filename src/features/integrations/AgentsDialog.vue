<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/**
 * Agents: list + detail panes (activity / logs / history). Runs on the
 * workspace's fixture agents; pause/resume also go to Aureon when it's the
 * adapter. Create, configure, schedule, start, stop, restart and delete have no
 * Aureon endpoint yet and are marked Proposed.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { agentsService, type ActivityRow, type LogRow, type RunRow } from '@/services/agents'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useSettings } from '@/stores/settings'
import { useActions } from '@/features/actions'
import { TIMELINE_TYPES } from '@/data/seed'
import { fmtStamp, pad } from '@/lib/date'
import { PROPOSED_AGENT_ACTS, useIntegrations, type AgentAct, type AgentPane } from './store'
import type { Agent } from '@/types'

const props = defineProps<{ sel?: string; detail?: boolean; pane?: AgentPane }>()
const ui = useUi()
const ws = useWorkspace()
const settings = useSettings()
const st = useIntegrations()
const actions = useActions()

if (props.sel) st.agSel = props.sel
if (props.detail != null) st.agDetail = props.detail
if (props.pane) st.agPane = props.pane

onMounted(st.startTick)
onUnmounted(st.stopTick)

const ST: Record<string, [string, string]> = {
  running: ['Running', 'var(--ok)'],
  idle: ['Idle', 'var(--text3)'],
  scheduled: ['Scheduled', 'var(--accent)'],
  paused: ['Paused', 'var(--warn)'],
  stopped: ['Stopped', 'var(--text3)'],
  failed: ['Failed', 'var(--bad)'],
  disconnected: ['Disconnected', 'var(--text3)'],
}
const stOf = (a: Agent) => ST[a.status] || ST.idle
const elapsed = (a: Agent) => {
  if (!a.startedAt) return '—'
  const t = Math.max(0, Math.floor((st.now - a.startedAt) / 1000))
  return Math.floor(t / 60) + 'm ' + pad(t % 60) + 's'
}
const hasProg = (a: Agent) => a.status === 'running' || a.status === 'paused'
const pct = (a: Agent) => Math.round(a.progress * 100) + '%'

const mob = computed(() => ui.mobile)
const err = computed(() => st.demo.agents === 'error')
const agent = computed(() => ws.agents.find((x) => x.id === st.agSel) || ws.agents[0])
const showList = computed(() => !mob.value || !st.agDetail)
const showDet = computed(() => !!agent.value && (!mob.value || st.agDetail))
const runningN = computed(() => ws.agents.filter((x) => x.status === 'running').length + ' running')

const rows = computed(() =>
  ws.agents.map((a) => ({
    a,
    st: stOf(a),
    sub: a.status === 'running' ? 'Running for ' + elapsed(a) : a.status === 'failed' ? a.err : 'Next · ' + a.next,
    subC: a.status === 'failed' ? 'var(--bad)' : 'var(--text3)',
    run: a.status === 'running',
  })),
)

interface Act {
  i: string
  l: string
  tip: string
  danger?: boolean
  run: () => void
}
const acts = computed<Act[]>(() => {
  const a = agent.value
  if (!a) return []
  const A = (i: string, l: string, act: string, o: { danger?: boolean } = {}): Act => ({
    i,
    l,
    tip: PROPOSED_AGENT_ACTS.has(act) ? l + ' · Proposed' : l,
    danger: o.danger,
    run: () => {
      if (act === 'logs' || act === 'history') st.agPane = act
      else if (act === 'configure' || act === 'schedule') ui.open('agF', { id: a.id, mode: act })
      else st.agAct(a.id, act as AgentAct)
    },
  })
  const byS: Record<string, Act[]> = {
    running: [A('pause', 'Pause', 'pause'), A('stop', 'Stop', 'stop'), A('restart_alt', 'Restart', 'restart')],
    paused: [A('play_arrow', 'Resume', 'resume'), A('stop', 'Stop', 'stop')],
    failed: [A('restart_alt', 'Restart', 'restart'), A('play_arrow', 'Start', 'start')],
  }
  return [
    ...(byS[a.status] || [A('play_arrow', 'Start', 'start')]),
    A('tune', 'Configure', 'configure'),
    A('schedule', 'Schedule', 'schedule'),
    A('terminal', 'View logs', 'logs'),
    A('history', 'Execution history', 'history'),
    A('delete', 'Delete agent', 'delete', { danger: true }),
  ]
})
const stats = computed(() => {
  const a = agent.value!
  return [
    { k: 'Last run', v: a.last },
    { k: 'Next run', v: a.next },
    { k: 'Running for', v: elapsed(a) },
    { k: 'Progress', v: hasProg(a) ? pct(a) : '—' },
  ]
})
const ACT_ICON: Record<string, string> = { agent_paused: 'pause', agent_resumed: 'play_arrow', scheduled_job_run: 'play_circle', scheduled_job_pause: 'pause_circle', scheduled_job_resume: 'play_circle' }
/**
 * Activity: in Aureon mode, the agent's audit trail (GET /api/v1/audit/events, admin-only):
 * every pause, resume and run-now Aureon recorded, by whom. Mock mode keeps this session's log.
 */
const tl = computed(() =>
  agent.value?.live
    ? (liveActivity.value || []).map((e) => ({ id: String(e.id), icon: ACT_ICON[e.type] || 'history', title: e.title, sub: 'by ' + e.by + ' · Aureon audit', right: fmtStamp(e.at) }))
    : ws.log
        .filter((l) => l.ref && l.ref.k === 'agent' && l.ref.id === agent.value?.id)
        .map((l) => ({ id: l.id, icon: TIMELINE_TYPES[l.type]?.i || 'smart_toy', title: l.title, sub: l.meta, right: fmtStamp(l.at) })),
)
const sampleLogs = computed(() => {
  const a = agent.value!
  const L: [string, string, string][] = [
    ['02:00:01', 'INFO', 'Agent ' + a.name + ' booted on ai-server-01'],
    ['02:00:02', 'INFO', 'Loaded config · schedule ' + a.schedule],
    ['02:00:04', 'INFO', 'Running: ' + a.cmd],
    ['02:03:17', 'INFO', 'Processed 1,248 records'],
    ['02:09:40', 'WARN', 'Slow response from upstream (2.4s)'],
    ...(a.status === 'failed' ? [['23:10:02', 'ERROR', a.err || ''] as [string, string, string]] : []),
    ['02:12:05', 'INFO', 'Checkpoint written'],
  ]
  return L.map((x) => ({ t: x[0], lv: x[1], m: x[2], c: x[1] === 'ERROR' ? 'var(--bad)' : x[1] === 'WARN' ? 'var(--warn)' : 'var(--text3)' }))
})
const sampleHist = [
  ['Today, 2:00am', '38m', 'Succeeded', 'var(--ok)'],
  ['Yesterday, 2:00am', '41m', 'Succeeded', 'var(--ok)'],
  ['Mon, 2:00am', '12m', 'Failed', 'var(--bad)'],
  ['Sun, 2:00am', '36m', 'Succeeded', 'var(--ok)'],
  ['Sat, 2:00am', '35m', 'Succeeded', 'var(--ok)'],
].map(([when, dur, res, c]) => ({ when, dur, res, c }))

/** Aureon mode: real logs and run history for the selected agent, read when the pane opens. */
const liveLogs = ref<LogRow[] | null>(null)
const liveActivity = ref<ActivityRow[] | null>(null)
const liveRuns = ref<RunRow[] | null>(null)
const liveErr = ref('')
const liveBusy = ref(false)
async function loadLive() {
  const a = agent.value
  if (!a?.live) return
  liveBusy.value = true
  liveErr.value = ''
  try {
    if (st.agPane === 'logs') liveLogs.value = await agentsService.logs(a.id)
    else if (st.agPane === 'history') liveRuns.value = await agentsService.runs(a.id)
    else liveActivity.value = await agentsService.activity(a.id, (a.jobId as string | null | undefined) ?? null)
  } catch (e) {
    const code = (e as { status?: number }).status
    liveErr.value = code === 403 ? (st.agPane === 'activity' ? 'Aureon’s audit trail is admin-only.' : 'Logs are admin-only in Aureon.') : (e as Error).message || 'Couldn’t load from Aureon'
  } finally {
    liveBusy.value = false
  }
}
watch(() => [agent.value?.id, st.agPane], () => {
  liveLogs.value = null
  liveRuns.value = null
  liveActivity.value = null
  void loadLive()
}, { immediate: true })
const lvColor = (lv: string) => (lv === 'ERROR' || lv === 'CRITICAL' ? 'var(--bad)' : lv === 'WARN' || lv === 'WARNING' ? 'var(--warn)' : 'var(--text3)')
const logs = computed(() => (agent.value?.live ? (liveLogs.value || []).map((l) => ({ ...l, c: lvColor(l.lv) })) : sampleLogs.value))
const hist = computed(() =>
  agent.value?.live
    ? (liveRuns.value || []).map((r) => ({ when: r.when, dur: r.dur, res: r.res, c: r.ok === true ? 'var(--ok)' : r.ok === false ? 'var(--bad)' : 'var(--text3)' }))
    : sampleHist,
)
const liveNote = computed(() => {
  if (!agent.value?.live) return ''
  if (liveBusy.value) return 'Loading from Aureon…'
  if (liveErr.value) return liveErr.value
  if (st.agPane === 'logs' && liveLogs.value && !liveLogs.value.length) return 'No log lines yet.'
  if (st.agPane === 'history' && liveRuns.value && !liveRuns.value.length) return 'No runs yet.'
  if (st.agPane === 'activity' && liveActivity.value && !liveActivity.value.length) return 'Aureon has no recorded actions for this agent.'
  return ''
})
const panes: { k: AgentPane; l: string }[] = [
  { k: 'activity', l: 'Activity' },
  { k: 'logs', l: 'Logs' },
  { k: 'history', l: 'History' },
]
const pick = (id: string) => {
  st.agSel = id
  st.agDetail = true
}
const create = () => ui.open('agF', { id: null, mode: 'create' })
const retry = () => (st.demo.agents = 'normal')
const pulse = (on: boolean) => (on ? 'pulse 1.8s infinite' : 'none')
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog v-swipe-tabs="'Agent panes'" name="agents" label="Agents" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-[18px] pr-3 pt-3.5">
        <button v-if="mob && st.agDetail" aria-label="Back" class="hbtn" @click="st.agDetail = false"><span class="ms text-[20px]">arrow_back</span></button>
        <span class="ms text-[22px] text-accent">smart_toy</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Agents</span>
          <span class="truncate text-[.74em] text-text3">{{ settings.s.ai }} · {{ runningN }}</span>
        </div>
        <button aria-label="Orchestration view" data-tip="Orchestration view" class="hbtn text-text2" @click="actions.openOrchestration()">
          <span class="ms text-[20px]">account_tree</span>
        </button>
        <span v-if="isMock" class="grid h-[22px] place-items-center rounded-[11px] bg-fill px-2 text-[.7em] font-[650] text-text2">Sample data</span>
        <button aria-label="Create agent" data-tip="Create agent · Proposed" class="hbtn" @click="create"><span class="ms text-[20px]">add</span></button>
        <button aria-label="Close" data-tip="Close" class="hbtn text-text2" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div v-if="err" class="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
      <span class="ms text-[44px] text-bad">lan</span>
      <div class="font-[650]">Can’t reach the agent server</div>
      <div class="max-w-[320px] text-[.86em] text-text2">{{ settings.s.ai }} didn’t respond in 10 seconds. Check the server or the URL in Settings.</div>
      <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-4 font-semibold text-on-accent" @click="retry">Retry</button>
    </div>

    <div v-else class="grid min-h-0 flex-1" :style="{ gridTemplateColumns: mob ? '1fr' : '320px 1fr' }">
      <div v-if="showList" class="flex min-h-0 flex-col border-r border-sep">
        <ScrollArea content-class="p-2">
          <button
            v-for="r in rows"
            :key="r.a.id"
            class="mb-0.5 flex w-full cursor-pointer items-start gap-3 rounded-r2 border-0 p-2.5 text-left hover:brightness-[.97]"
            :style="{ background: r.a.id === st.agSel ? 'var(--accent-soft)' : 'transparent' }"
            @click="pick(r.a.id)"
          >
            <span class="grid h-[38px] w-[38px] flex-none place-items-center rounded-[11px] bg-fill"><span class="ms text-[20px]">{{ r.a.icon }}</span></span>
            <span class="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span class="flex items-center gap-1.5">
                <span class="font-mono text-[.88em] font-semibold">{{ r.a.name }}</span>
                <span class="text-[.7em] text-text3">{{ r.a.type || '' }}</span>
                <span class="ml-auto flex items-center gap-[5px] text-[.72em] font-semibold" :style="{ color: r.st[1] }">
                  <span class="h-[7px] w-[7px] rounded-full" :style="{ background: r.st[1], animation: pulse(r.run) }" />{{ r.st[0] }}
                </span>
              </span>
              <span class="truncate text-[.76em] tabular-nums" :style="{ color: r.subC }">{{ r.sub }}</span>
              <span v-if="hasProg(r.a)" class="mt-[3px] h-1 overflow-hidden rounded-sm bg-fill">
                <span
                  class="block h-full rounded-sm"
                  :style="{
                    width: pct(r.a),
                    background: r.run ? 'linear-gradient(90deg, var(--accent), color-mix(in oklch, var(--accent) 45%, white), var(--accent))' : 'var(--warn)',
                    backgroundSize: '200% 100%',
                    animation: r.run ? 'shimmer 2s linear infinite' : 'none',
                    transition: 'width 1s linear',
                  }"
                />
              </span>
            </span>
          </button>
        </ScrollArea>
      </div>

      <div v-if="showDet && agent" class="flex min-h-0 min-w-0 flex-col">
        <ScrollArea content-class="flex flex-col gap-4 p-[18px]">
          <div class="flex items-center gap-3">
            <span class="grid h-12 w-12 flex-none place-items-center rounded-[14px] bg-accent-soft text-accent"><span class="ms text-[26px]">{{ agent.icon }}</span></span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="font-mono font-[680]">{{ agent.name }}</span>
              <span class="text-[.82em] text-text2">{{ agent.desc }}</span>
            </div>
            <span class="flex h-[26px] items-center gap-1.5 rounded-[13px] bg-fill px-2.5 text-[.76em] font-[650]" :style="{ color: stOf(agent)[1] }">
              <span class="h-[7px] w-[7px] rounded-full" :style="{ background: stOf(agent)[1], animation: pulse(agent.status === 'running') }" />{{ stOf(agent)[0] }}
            </span>
          </div>
          <div v-if="agent.status === 'failed' && agent.err" role="alert" class="flex gap-2.5 rounded-r3 px-3 py-2.5 text-[.84em] text-bad" style="background: color-mix(in oklch, var(--bad) 12%, transparent)">
            <span class="ms text-[18px]">error</span><span class="text-text">{{ agent.err }}</span>
          </div>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="b in acts"
              :key="b.l"
              :aria-label="b.l"
              :data-tip="b.tip"
              class="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-xl border border-sep bg-glass hover:bg-hover active:scale-[.92]"
              :style="{ color: b.danger ? 'var(--bad)' : 'var(--text)' }"
              @click="b.run"
            >
              <span class="ms text-[20px]">{{ b.i }}</span>
            </button>
          </div>
          <div class="grid gap-px overflow-hidden rounded-r2 bg-sep" style="grid-template-columns: repeat(auto-fit, minmax(130px, 1fr))">
            <div v-for="m in stats" :key="m.k" class="flex flex-col gap-0.5 bg-glass-strong px-3 py-2.5">
              <span class="text-[.72em] text-text3">{{ m.k }}</span><span class="text-[.86em] font-[560] tabular-nums">{{ m.v }}</span>
            </div>
          </div>
          <div v-if="hasProg(agent)" class="h-1.5 flex-none overflow-hidden rounded-[3px] bg-fill">
            <div class="h-full rounded-[3px] bg-accent" :style="{ width: pct(agent), transition: 'width 1s linear' }" />
          </div>
          <SegPills v-model="st.agPane" :options="panes" label="Agent panes" track-class="self-start" />
          <div v-if="st.agPane === 'activity'" class="flex flex-col gap-0.5">
            <div v-if="!tl.length && !agent.live" class="py-2 text-[.86em] text-text3">No recent activity in this session.</div>
            <div v-for="t in tl" :key="t.id" class="flex items-center gap-2.5 border-b border-sep py-2 text-[.86em]">
              <span class="ms text-[17px] text-text2">{{ t.icon }}</span>
              <span class="flex min-w-0 flex-1 flex-col"><span>{{ t.title }}</span><span class="text-[.86em] text-text3">{{ t.sub }}</span></span>
              <span class="text-[.86em] text-text3">{{ t.right }}</span>
            </div>
          </div>
          <div v-if="liveNote" class="py-3 text-center text-[.84em] text-text2">{{ liveNote }}</div>
          <div v-if="st.agPane === 'logs' && logs.length" class="overflow-x-auto rounded-r3 bg-fill p-3 font-mono text-[.76em] leading-[1.7] [scrollbar-width:none]">
            <div v-for="(l, i) in logs" :key="i" class="flex gap-2.5 whitespace-nowrap">
              <span class="text-text3">{{ l.t }}</span><span class="w-11" :style="{ color: l.c }">{{ l.lv }}</span><span>{{ l.m }}</span>
            </div>
          </div>
          <div v-if="st.agPane === 'history'" class="flex flex-col">
            <div v-for="(h, i) in hist" :key="i" class="flex items-center gap-2.5 border-b border-sep py-[9px] text-[.86em]">
              <span class="h-2 w-2 rounded-full" :style="{ background: h.c }" />
              <span class="flex-1">{{ h.when }}</span>
              <span class="tabular-nums text-text3">{{ h.dur }}</span>
              <span class="w-[76px] text-right font-semibold" :style="{ color: h.c }">{{ h.res }}</span>
            </div>
          </div>
        </ScrollArea>
      </div>
    </div>
  </GlassDialog>
</template>

<style scoped>
.hbtn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
</style>
