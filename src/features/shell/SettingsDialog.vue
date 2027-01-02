<script setup lang="ts">
/** Settings: calendar overlays, Bubbles/AI models, voice, trading, notifications, integrations, cards, preview states. */
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useTodo } from '@/features/todo/store'
import { useMockAdapters } from '@/api/client'
import { useAureon } from '@/stores/aureon'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useSettings, type WorkspaceSettings } from '@/stores/settings'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useShell } from './store'
import { useWriting } from '@/features/writing-assistant/engine'
import { geminiStatus, pickModel, type GeminiStatus } from '@/features/notes/formatAi'
import { useLegacyImport } from '@/stores/legacyImport'

const props = defineProps<{ section?: string | null }>()
const ui = useUi()
const settings = useSettings()
const shell = useShell()
/** Card restore lives in the Todo feature; it is optional until that feature provides it. */
const act = useActions()
const todoStore = useTodo()
const mock = useMockAdapters()
const legacy = useLegacyImport()
// production: see what the previous Astra (dev01) workspace still has that isn't here
onMounted(() => {
  if (!mock && legacy.state !== 'importing' && legacy.state !== 'checking') void legacy.check()
})
const writing = useWriting()
/** what Aureon really reports for the writing assistant (no made-up availability) */
const writingSub = computed(() => {
  if (!settings.s.writingOn) return 'Off · spelling, grammar and rewrite suggestions you approve one by one'
  const c = writing.cfg
  if (c.state === 'checking' || c.state === 'unknown') return 'Connecting to Aureon…'
  if (c.state === 'ready') return `On · ${c.provider === 'anthropic' ? 'Claude' : c.provider || 'Aureon'}${c.model ? ' · ' + c.model : ''} via Aureon`
  if (c.state === 'unsupported') return 'Not available on this Aureon server yet'
  if (c.state === 'off') return c.reason || 'Turned off on the Aureon server'
  return c.reason || 'Aureon is not reachable'
})
/** whether Gemini really is ready to format notes, as Aureon reports it */
const geminiState = ref<GeminiStatus | null>(null)
onMounted(() => void geminiStatus().then((x) => (geminiState.value = x), () => (geminiState.value = { info: null, why: 'Aureon is not reachable' })))
const formatSub = computed(() => {
  if (!settings.s.notesAutoFormat) return 'Off · notes are formatted only when you press Format'
  const g = geminiState.value
  if (!g) return 'Connecting to Aureon…'
  return g.info ? `On · what you type or paste in a note is laid out by ${pickModel(g.info)}, sent to Google through Aureon` : 'Waiting · ' + g.why
})
const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const legacyRow = computed<Row>(() => {
  const L = legacy
  const p = L.preview
  const n = p ? p.tasks.length + p.notes.length + p.reminders.length : 0
  const c = L.source?.counts
  const sub =
    L.state === 'checking' ? 'Checking Aureon…'
    : L.state === 'importing' ? 'Importing and saving to Aureon…'
    : L.state === 'none' ? 'No previous workspace found on Aureon'
    : L.state === 'error' ? L.error
    : L.state === 'available' && p ? `${[pl(p.tasks.length, 'task'), pl(p.notes.length, 'note'), pl(p.reminders.length, 'reminder')].join(' · ')} not here yet`
    : L.state === 'done' && c ? `Everything is here (${pl(c.todos, 'todo')}, ${pl(c.tasks, 'task')}, ${pl(c.notes, 'note')}, ${pl(c.reminders, 'reminder')} in dev01)`
    : 'Todos, tasks, notes and reminders from ASTRA dev01'
  return {
    key: 'legacy', kind: 'btn', label: 'Previous Astra workspace', sub,
    btn: L.state === 'importing' ? 'Importing…' : n ? `Import ${n}` : 'Check again',
    act: () => (L.state === 'importing' || L.state === 'checking' ? undefined : n ? void L.run() : void L.check()),
  }
})

type Opt = { k: string | number | boolean; l: string }
type Row =
  | { key: string; kind: 'info'; label: string }
  | { key: string; kind: 'toggle'; label: string; sub?: string; on: boolean; toggle: () => void }
  | { key: string; kind: 'seg'; label: string; sub?: string; opts: Opt[]; cur: Opt['k']; pick: (k: Opt['k']) => void }
  | { key: string; kind: 'select'; label: string; value: string; opts: [string, string][]; set: (v: string) => void }
  | { key: string; kind: 'text'; label: string; sub?: string; value: string; set: (v: string) => void }
  | { key: string; kind: 'btn'; label: string; sub?: string; btn: string; act: () => void }
interface Group {
  key: string
  title: string
  icon: string
  rows: Row[]
}

type BoolKey = { [K in keyof WorkspaceSettings]: WorkspaceSettings[K] extends boolean ? K : never }[keyof WorkspaceSettings]
type StrKey = { [K in keyof WorkspaceSettings]: WorkspaceSettings[K] extends string ? K : never }[keyof WorkspaceSettings]

const groups = computed<Group[]>(() => {
  const st = settings.s
  const dm = shell.demo
  const tg = (k: BoolKey, label: string, sub?: string): Row => ({ key: k, kind: 'toggle', label, sub, on: st[k], toggle: () => settings.set(k, !st[k]) })
  const sel = (k: StrKey, label: string, opts: [string, string][]): Row => ({ key: k, kind: 'select', label, value: st[k], opts, set: (v) => settings.set(k, v) })
  const M: [string, string][] = [
    ['aureon-lite', 'Aureon lite (fast)'], ['llama3.1-8b', 'Llama 3.1 8B · Ollama'], ['gemini-flash', 'Gemini Flash'], ['claude-haiku', 'Claude Haiku'],
    ['claude-sonnet', 'Claude Sonnet'], ['gpt-4o-mini', 'GPT-4o mini'], ['aureon-voice', 'Aureon voice'],
  ]
  const hidden = todoStore.cards.filter((c) => !c.on).length
  return [
    {
      key: 'cal', title: 'Calendar', icon: 'calendar_month',
      rows: [
        { key: 'ws', kind: 'seg', label: 'Week starts on', opts: [{ k: 1, l: 'Monday' }, { k: 0, l: 'Sunday' }], cur: st.weekStart, pick: (v) => settings.set('weekStart', v as 0 | 1) },
        tg('google', 'Google Calendar sync', st.google ? 'Sample account · two-way sync' : 'Off'),
        tg('gov', 'Indian government holidays'),
        tg('hindu', 'Hindu festivals'),
        tg('pournami', 'Pournami'),
        tg('sankata', 'Sankatahara Chaturthi'),
        { key: 'note', kind: 'info', label: 'Festival and lunar dates in this prototype are sample data.' },
      ],
    },
    {
      key: 'ai2', title: 'Bubbles and AI', icon: 'cloud',
      rows: [
        tg('aiOn', 'AI assistance', st.aiOn ? 'Bubbles checks tasks and notes' : 'Off · everything else keeps working'),
        // the prototype's model pickers exist only with the mock adapter: production shows what Aureon reports
        ...(mock
          ? [
              sel('provider', 'Provider', [['aureon', 'Aureon private gateway'], ['ollama', 'Ollama'], ['gemini', 'Gemini'], ['claude', 'Claude'], ['openai', 'OpenAI'], ['custom', 'Custom']]),
              sel('mSpell', 'Spelling', M),
              sel('mGrammar', 'Grammar', M),
              sel('mMerge', 'Note consolidation', M),
              sel('mVoice', 'Voice conversations', M),
              sel('mTask', 'Task analysis', M),
            ]
          : []),
        tg('notesAutoFormat', 'Format notes automatically', formatSub.value),
        tg('writingOn', 'Writing assistant', writingSub.value),
        ...(st.writingOn
          ? [
              { key: 'wm', kind: 'seg', label: 'Check my writing', sub: st.writingMode === 'auto' ? 'While I type · the paragraph you are writing is sent to Aureon after a pause' : 'Only when I ask · nothing is sent until you press Check', opts: [{ k: 'manual', l: 'When I ask' }, { k: 'auto', l: 'While I type' }], cur: st.writingMode === 'auto' ? 'auto' : 'manual', pick: (v) => settings.set('writingMode', String(v)) } as Row,
              tg('writingSpell', 'Spelling'),
              tg('writingGrammar', 'Grammar and punctuation'),
              tg('writingSentences', 'Clearer sentences', 'Suggest simpler wording for hard-to-read sentences'),
              { key: 'wst', kind: 'seg', label: 'Preferred style', opts: [{ k: 'neutral', l: 'Neutral' }, { k: 'professional', l: 'Professional' }, { k: 'friendly', l: 'Friendly' }, { k: 'concise', l: 'Concise' }], cur: st.writingStyle, pick: (v) => settings.set('writingStyle', String(v)) } as Row,
              { key: 'wpi', kind: 'info', label: 'Only the sentence or paragraph being checked is sent to Aureon, never other notes, tasks, keys or attachments. Nothing changes until you press Accept, and suggestions are not stored.' } as Row,
            ]
          : []),
        { key: 'aii', kind: 'info', label: 'Environment secrets and unrelated private data are never sent to Bubbles.' },
      ],
    },
    {
      key: 'vo', title: 'Voice', icon: 'graphic_eq',
      rows: [
        {
          key: 'vc', kind: 'seg', label: 'Voice backend', sub: 'WebSocket or WebRTC · provider-independent',
          opts: [{ k: 'simulated', l: 'Simulated' }, { k: 'connecting', l: 'Connecting' }, { k: 'connected', l: 'Connected' }, { k: 'disconnected', l: 'Off' }],
          cur: st.voiceConn, pick: (v) => settings.set('voiceConn', String(v)),
        },
        {
          key: 'vs', kind: 'btn', label: 'Voice settings', btn: 'Open',
          act: () => {
            ui.close('settings')
            act.openVoice('expanded', false)
          },
        },
      ],
    },
    {
      key: 'trading', title: 'Trading', icon: 'candlestick_chart',
      rows: [
        { key: 'tu', kind: 'text', label: 'Destination', sub: 'To be decided · Astra uses /trading/:section', value: st.tradeUrl, set: (v) => settings.set('tradeUrl', v) },
        tg('tradeSame', 'Open in the same tab', 'Keeps one signed-in session'),
      ],
    },
    {
      key: 'n', title: 'Notifications', icon: 'notifications',
      rows: [
        tg('banners', 'Banners'),
        tg('sound', 'Sound'),
        tg('badge', 'Badge on reminders button'),
        tg('haptics', 'Haptic feedback', 'A light tap when you press controls on a phone or tablet'),
        { key: 'sn', kind: 'seg', label: 'Default snooze', opts: [{ k: '10m', l: '10 min' }, { k: '1h', l: '1 hour' }, { k: 'tom', l: 'Tomorrow' }], cur: st.snooze, pick: (v) => settings.set('snooze', String(v)) },
      ],
    },
    {
      key: 'i', title: 'Integrations', icon: 'hub',
      rows: [
        { key: 'ai', kind: 'text', label: 'AI agent server', sub: 'Private server URL', value: st.ai, set: (v) => settings.set('ai', v) },
        mock
          ? {
              key: 'gh', kind: 'btn', label: 'GitHub', sub: dm.gh === 'connected' ? '@dev-sample · sample data' : 'Not connected',
              btn: dm.gh === 'connected' ? 'Disconnect' : 'Connect', act: () => (dm.gh = dm.gh === 'connected' ? 'disconnected' : 'connected'),
            }
          : {
              // Aureon holds the GitHub credentials; the browser can only show the connection and open it
              key: 'gh', kind: 'btn', label: 'GitHub',
              sub: !useAureon().github ? 'Checked when you open GitHub' : useAureon().github!.configured ? `@${useAureon().github!.login || 'GitHub'} · via Aureon` : 'Not configured on the server',
              btn: 'Open', act: () => act.openGithub(),
            },
        { key: 'mk', kind: 'btn', label: 'Music API keys', sub: mock ? 'Mock adapter · sample keys' : 'Apps that use Aureon Music · issue, revoke, regenerate', btn: 'Manage', act: () => act.openMusicKeys() },
        ...(mock ? [] : [legacyRow.value]),
      ],
    },
    {
      key: 'cards', title: 'Workspace cards', icon: 'dashboard_customize',
      rows: [
        { key: 'rc', kind: 'btn', label: hidden + ' hidden', btn: 'Restore all', act: () => (hidden ? todoStore.restoreCards() : ui.toast('All cards are visible', 'dashboard_customize')) },
        { key: 'ci', kind: 'info', label: 'Drag the cards in Todo to reorder them.' },
      ],
    },
    {
      key: 'd', title: mock ? 'Preview states' : 'Assistant', icon: mock ? 'science' : 'cloud',
      // prototype state previews exist only in mock mode; production keeps the real toggles
      rows: ([
        { key: 'dt', kind: 'seg', label: 'Todo list', opts: [{ k: 'normal', l: 'Normal' }, { k: 'loading', l: 'Loading' }, { k: 'empty', l: 'Empty' }, { k: 'error', l: 'Error' }], cur: dm.todo, pick: (v) => (dm.todo = v as typeof dm.todo) },
        { key: 'dg', kind: 'seg', label: 'GitHub', opts: [{ k: 'connected', l: 'Live' }, { k: 'loading', l: 'Loading' }, { k: 'disconnected', l: 'Off' }, { k: 'error', l: 'Error' }], cur: dm.gh, pick: (v) => (dm.gh = v as typeof dm.gh) },
        { key: 'da', kind: 'seg', label: 'Agents', opts: [{ k: 'normal', l: 'Normal' }, { k: 'error', l: 'Unreachable' }], cur: dm.agents, pick: (v) => (dm.agents = v as typeof dm.agents) },
      ] as Row[]).filter((x) => mock || !['dt', 'dg', 'da'].includes(x.key)).concat([
        { key: 'ro', kind: 'btn', label: 'Show rollover prompt again', btn: 'Open', act: () => act.openRollover() },
        { key: 'dai', kind: 'seg', label: 'Bubbles', opts: [{ k: true, l: 'Online' }, { k: false, l: 'Offline' }], cur: st.aiOn, pick: (v) => settings.set('aiOn', !!v) },
      ] as Row[]),
    },
  ]
})

const sub = (r: Row) => ('sub' in r ? r.sub : '') || ''
const val = (e: Event) => (e.target as HTMLInputElement).value

/** `section` scrolls that group into view (e.g. 'trading' from the Trading dialog). */
const body = ref<HTMLElement | null>(null)
onMounted(async () => {
  if (!props.section) return
  await nextTick()
  body.value?.querySelector<HTMLElement>(`[data-sec="${props.section}"]`)?.scrollIntoView({ block: 'start' })
})
</script>

<template>
  <GlassDialog name="settings" label="Settings" tall body-class="flex flex-col gap-[18px] px-4 pb-6 pt-3.5">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 border-b border-sep pb-2.5 pl-[18px] pr-3 pt-3.5">
        <span class="ms text-[22px] text-accent">settings</span>
        <span class="flex-1 text-[1.05em] font-[680]">Settings</span>
        <button aria-label="Close" class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>
    <div ref="body" class="contents">
      <div v-for="g in groups" :key="g.key" :data-sec="g.key === 'ai2' ? 'ai' : g.key" class="flex scroll-mt-3 flex-col gap-1.5">
        <div class="flex items-center gap-1.5 px-1 text-[.8em] font-[650] text-text2">
          <span class="ms text-[16px]">{{ g.icon }}</span>{{ g.title }}
        </div>
        <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
          <div v-for="r in g.rows" :key="r.key" class="flex min-h-[48px] flex-wrap items-center gap-3 border-b border-sep px-3 py-2.5">
            <span v-if="r.kind === 'info'" class="flex-1 text-[.78em] text-text3">{{ r.label }}</span>
            <span v-else-if="sub(r)" class="flex min-w-[140px] flex-1 flex-col">
              <span class="text-[.9em]">{{ r.label }}</span>
              <span class="text-[.76em] text-text3">{{ sub(r) }}</span>
            </span>
            <span v-else class="min-w-[140px] flex-1 text-[.9em]">{{ r.label }}</span>

            <SwitchToggle v-if="r.kind === 'toggle'" :model-value="r.on" :label="r.label" @update:model-value="r.toggle" />
            <div v-else-if="r.kind === 'seg'" class="flex flex-wrap rounded-[9px] bg-fill p-0.5">
              <button
                v-for="o in r.opts"
                :key="String(o.k)"
                class="h-7 cursor-pointer rounded-[7px] border-0 px-2.5 text-[.78em] font-[550]"
                :style="{
                  background: r.cur === o.k ? 'var(--glass-strong)' : 'transparent',
                  boxShadow: r.cur === o.k ? 'var(--sh-sm), var(--hl)' : 'none',
                  color: r.cur === o.k ? 'var(--text)' : 'var(--text2)',
                }"
                @click="r.pick(o.k)"
              >
                {{ o.l }}
              </button>
            </div>
            <MenuSelect
              v-else-if="r.kind === 'select'"
              class="max-w-[230px]"
              variant="chip"
              :model-value="r.value"
              :label="r.label"
              :options="r.opts.map(([v, l]) => ({ value: v, label: l }))"
              @update:model-value="r.set"
            />
            <input
              v-else-if="r.kind === 'text'"
              :value="r.value"
              :aria-label="r.label"
              class="h-[34px] min-w-[180px] flex-1 rounded-lg border border-sep bg-glass-strong px-2.5 font-mono text-[.82em]"
              @input="r.set(val($event))"
            />
            <button
              v-else-if="r.kind === 'btn'"
              class="h-8 flex-none cursor-pointer rounded-2xl border-0 bg-glass-strong px-3.5 text-[.82em] font-semibold"
              @click="r.act"
            >
              {{ r.btn }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </GlassDialog>
</template>
