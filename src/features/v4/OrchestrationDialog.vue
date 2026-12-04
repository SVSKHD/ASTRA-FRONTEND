<script setup lang="ts">
/**
 * Orchestration: draws only the relationships Aureon reports — the API → scheduler,
 * a scheduled job's agent (scheduler → agent) and the agent name on each AI gateway
 * call (agent → Claude gateway), plus vault/approval use. Moving lines mean a run is
 * active. Below 1100px the graph and the detail panel stack and scroll together.
 */
import { computed } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { agentsService } from '@/services/agents'
import { useTheme } from '@/stores/theme'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { Agent } from '@/types'
import { useV4 } from './store'

const ui = useUi()
const ws = useWorkspace()
const theme = useTheme()
const v4 = useV4()

const narrow = computed(() => ui.width < 1100)
const motionOn = computed(() => theme.motion > 0 && !ui.prefersReducedMotion)

/** agents whose runs call the Claude gateway / read scoped secrets (sample registry data) */
const AI: Record<string, 1> = { a2: 1, a4: 1, a7: 1 }
const VA: Record<string, 1> = { a1: 1, a4: 1, a5: 1 }

interface GNode {
  id: string
  x: number
  y: number
  l: string
  i: string
  sub: string
  st: string
  a?: Agent
}
const nodes = computed<GNode[]>(() => {
  const ag = ws.agents
  const n = ag.length
  return [
    { id: 'api', x: 13, y: 30, l: 'Aureon API', i: 'dns', sub: 'FastAPI · /api', st: 'ok' },
    { id: 'sch', x: 13, y: 70, l: 'Scheduler', i: 'schedule', sub: 'Cron jobs', st: 'ok' },
    ...ag.map((a, i) => ({ id: a.id, x: 50, y: 7 + i * (86 / Math.max(1, n - 1)), l: a.name, i: a.icon, sub: a.type || '', st: a.status, a })),
    { id: 'gw', x: 85, y: 22, l: 'Claude gateway', i: 'neurology', sub: 'AI provider', st: 'ok' },
    { id: 'apr', x: 85, y: 52, l: 'Approval engine', i: 'verified', sub: 'Human sign-off', st: 'ok' },
    { id: 'vault', x: 85, y: 82, l: 'Settings vault', i: 'key', sub: 'Scoped secrets', st: 'ok' },
  ]
})
const byId = computed(() => Object.fromEntries(nodes.value.map((x) => [x.id, x])) as Record<string, GNode>)
const sel = computed(() => v4.orchSel || 'a1')

const edges = computed(() => {
  const E: [string, string, boolean][] = [['api', 'sch', false]]
  ws.agents.forEach((a) => {
    const run = a.status === 'running'
    if (a.schedule) E.push(['sch', a.id, run])
    if (AI[a.id]) E.push([a.id, 'gw', run])
    if (VA[a.id]) E.push([a.id, 'vault', false])
    if (a.id === 'a3') E.push([a.id, 'apr', false])
  })
  const P = byId.value
  return E.filter(([f, t]) => P[f] && P[t]).map(([f, t, act], i) => {
    const A = P[f]
    const B = P[t]
    const mx = (A.x + B.x) / 2
    const on = sel.value === f || sel.value === t
    return {
      key: i,
      d: `M${A.x} ${A.y} C${mx} ${A.y} ${mx} ${B.y} ${B.x} ${B.y}`,
      stroke: act || on ? 'var(--accent)' : 'var(--text3)',
      op: act || on ? 0.9 : 0.4,
      w: act ? 2.2 : 1.4,
      dash: act ? '6 6' : undefined,
      anim: act && motionOn.value ? 'dashFlow 1s linear infinite' : 'none',
    }
  })
})

const DOT: Record<string, string> = { running: 'var(--ok)', ok: 'var(--ok)', failed: 'var(--bad)', disconnected: 'var(--bad)', paused: 'var(--warn)' }

const INF: Record<string, [string, string]> = {
  api: ['The FastAPI app. Agents register here and report a heartbeat.', 'GET /api/agents · GET /api/system/status'],
  sch: ['Runs scheduled jobs. Each job names one agent; that link is what the lines show.', 'GET /api/scheduler/jobs · POST …/jobs/{id}/run'],
  gw: ['Every Claude call goes through the gateway and is tagged with the calling agent and its budget.', 'GET /api/ai/usage'],
  apr: ['Risky actions wait here for a human approval, with password re-auth.', 'GET /api/v1/approvals/inbox'],
  vault: ['Secrets agents need are read on the server. They never reach the browser, Gmail or Bubbles.', 'GET /api/v1/settings (masked)'],
}
const node = computed(() => byId.value[sel.value] || byId.value.api)
const agent = computed(() => node.value.a)
const rows = computed(() => {
  const a = agent.value
  if (!a) return []
  const r: [string, string][] = [
    ['Identifier', a.id],
    ['State', a.status],
    ['Schedule', a.schedule || 'None'],
    ['Last run', a.last],
    ['Next run', a.next],
    ['Command', a.cmd || '—'],
  ]
  if (a.err) r.push(['Last error', a.err])
  return r
})
const running = computed(() => ws.agents.filter((x) => x.status === 'running').length + ' running now')

type Act = 'start' | 'pause' | 'resume'
function agAct(a: Agent, act: Act) {
  const P: Record<Act, Partial<Agent>> = {
    start: { status: 'running', progress: 0, startedAt: Date.now(), err: null },
    pause: { status: 'paused' },
    resume: { status: 'running', startedAt: a.startedAt || Date.now() },
  }
  ws.updAgent(a.id, P[act])
  const V = { start: 'started', pause: 'paused', resume: 'resumed' }[act]
  ws.addLog('agent_run', a.name + ' ' + V, { k: 'agent', id: a.id }, 'Manual action')
  ui.toast(a.name + ' ' + V, 'smart_toy')
  if (act === 'pause') agentsService.pause(a.id).catch(() => {})
  else if (act === 'resume') agentsService.resume(a.id).catch(() => {})
}
function openRuns(a: Agent) {
  ui.close('orch')
  ui.open('agents', { sel: a.id, detail: true })
}

const bodyClass = computed(() =>
  narrow.value ? 'grid grid-cols-[minmax(0,1fr)] grid-rows-[max-content_max-content]' : 'grid grid-cols-[minmax(0,1fr)_300px] grid-rows-[minmax(0,1fr)] !overflow-y-hidden',
)
</script>

<template>
  <GlassDialog name="orch" label="Agent orchestration" size="L" tall :body-class="bodyClass">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-[18px] pr-3 pt-3.5">
        <span class="ms text-[24px] text-accent">account_tree</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Orchestration</span>
          <span class="truncate text-[.74em] text-text2">{{ running }} · sample registry data</span>
        </div>
        <button aria-label="Close" data-tip="Close" class="or-close" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div class="flex min-w-0 flex-col overflow-x-auto [scrollbar-width:none]" :class="narrow ? 'min-h-max overflow-y-visible' : 'min-h-0 overflow-y-auto'">
      <div class="relative my-3 mx-[18px] min-w-[560px] flex-1" :style="{ minHeight: narrow ? '380px' : '420px' }">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <path
            v-for="e in edges"
            :key="e.key"
            :d="e.d"
            fill="none"
            :stroke="e.stroke"
            :stroke-opacity="e.op"
            :stroke-width="e.w"
            vector-effect="non-scaling-stroke"
            :stroke-dasharray="e.dash"
            :style="{ animation: e.anim }"
          />
        </svg>
        <button
          v-for="n in nodes"
          :key="n.id"
          class="absolute flex w-max max-w-[170px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-[14px] border py-1.5 pl-2 pr-3 text-left text-text shadow-elev hover:brightness-[1.08]"
          :style="{
            left: n.x + '%',
            top: n.y + '%',
            transform: 'translate(-50%,-50%)',
            borderColor: n.id === sel ? 'var(--accent)' : 'var(--line)',
            background: n.id === sel ? 'var(--accent-soft)' : 'var(--glass-strong)',
            backdropFilter: 'blur(var(--blur)) saturate(1.6)',
          }"
          :aria-pressed="n.id === sel"
          @click="v4.orchSel = n.id"
        >
          <span class="relative grid h-[26px] w-[26px] flex-none place-items-center rounded-lg bg-fill">
            <span class="ms text-[16px]">{{ n.i }}</span>
            <span class="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-[1.5px] border-glass-strong" :style="{ background: DOT[n.st] || 'var(--text3)' }" />
          </span>
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-[.78em] font-[620]">{{ n.l }}</span>
            <span class="truncate text-[.66em] text-text2">{{ n.sub }}</span>
          </span>
        </button>
      </div>
      <span class="px-[18px] pb-3.5 text-[.74em] leading-normal text-text2 [text-wrap:pretty]">
        Lines come from fields Aureon reports: a scheduled job’s agent, and the agent name on each AI gateway call. Moving lines mean a run is active now. Aureon doesn’t model agent-to-agent handoffs or shared memory, so none are drawn.
      </span>
    </div>

    <div class="flex min-h-0 flex-col gap-3 border-l border-t border-sep p-4 [scrollbar-width:none]" :class="narrow ? 'overflow-y-visible' : 'overflow-y-auto'">
      <div class="flex flex-col gap-0.5">
        <span class="font-[680]">{{ agent ? agent.name : node.l }}</span>
        <span class="text-[.78em] text-text2">{{ agent ? (agent.type || '') + ' agent' : node.sub }}</span>
      </div>
      <span v-if="!agent" class="text-[.84em] leading-normal [text-wrap:pretty]">{{ INF[node.id][0] }}</span>
      <template v-else>
        <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
          <div v-for="[k, v] in rows" :key="k" class="flex gap-2.5 border-b border-sep px-2.5 py-2 text-[.8em]">
            <span class="w-[76px] flex-none text-text2">{{ k }}</span><span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ v }}</span>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button class="or-btn" @click="agAct(agent, agent.status === 'paused' ? 'resume' : 'pause')">{{ agent.status === 'paused' ? 'Resume' : 'Pause' }}</button>
          <button class="or-btn" @click="agAct(agent, 'start')">Run now</button>
          <button class="or-btn !bg-accent !font-[650] !text-on-accent" @click="openRuns(agent)">Runs and logs</button>
        </div>
        <span class="text-[.74em] leading-normal text-text2">Aureon supports pause, resume and run-now for admins. Creating, deleting or restarting agents isn’t in its API.</span>
      </template>
      <code class="font-mono text-[.72em] text-text2 [overflow-wrap:anywhere]">{{ agent ? 'GET /api/agents/' + agent.id + ' · …/runs · …/logs' : INF[node.id][1] }}</code>
    </div>
  </GlassDialog>
</template>

<style scoped>
.or-close {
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
.or-close:hover {
  background: var(--hover);
}
.or-btn {
  height: 32px;
  padding: 0 14px;
  border-radius: 16px;
  border: 0;
  background: var(--fill);
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
  font-size: 0.82em;
}
</style>
