<script setup lang="ts">
/**
 * /uikit — Spasta's design system: themes, tokens, type, every form element and shared
 * component, live, with usage, source and a component map of where each one is used.
 * Check it before building anything: reuse what exists (CLAUDE.md).
 *
 * Rendered inside the app frame, so every preview uses the active theme, glass and fonts.
 * The examples use made-up labels; nothing here reads or changes your workspace.
 * Source files load only when opened (Vite ?raw), so this page costs the app nothing.
 */
import { computed, defineAsyncComponent, onMounted, reactive, ref } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegPills from '@/features/integrations/SegPills.vue'
import SegTabs from '@/features/v4/SegTabs.vue'
import TodoRow, { type TodoRowModel } from '@/features/todo/TodoRow.vue'
import TagCreate from '@/components/ui/TagCreate.vue'
import ChecklistEditor from '@/features/todo/ChecklistEditor.vue'
import BranchTree from '@/features/integrations/BranchTree.vue'
import SwipeRow from '@/components/ui/SwipeRow.vue'
import AIActivityBubble, { type BubbleState } from '@/components/ui/AIActivityBubble.vue'
import ProviderLogo from '@/components/ui/ProviderLogo.vue'
import ThinkingOrb, { type OrbActivity } from '@/components/ui/ThinkingOrb.vue'
import ZoomStage from '@/components/ui/ZoomStage.vue'
import { Gauge, GaugeArc, GaugeTicks, GaugeTrack, GaugeValue, LinearGauge } from '@/components/ui/gauge'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import SandboxFrame from '@/components/ui/SandboxFrame.vue'
import { sandboxDoc } from '@/features/artifacts/registry'
import COMPONENT_MAP from 'virtual:component-map'
import { THEMES } from '@/theme/themes'
import { buildBranchTree } from '@/features/integrations/branchTree'
import type { TaskCheck } from '@/types'
import { useWriting } from '@/features/writing-assistant/engine'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import MuscleMap from '@/features/fitness/MuscleMap.vue'
import FitChart from '@/features/fitness/FitChart.vue'
import Carousel from '@/components/ui/Carousel.vue'
import PlacePhoto from '@/features/places/PlacePhoto.vue'
/** three.js loads only when the demo below is switched on */
const Exercise3DViewer = defineAsyncComponent(() => import('@/features/fitness/three/Exercise3DViewer.vue'))

const ui = useUi()
const theme = useTheme()

/** every component file, as text, loaded on demand */
const SOURCES = import.meta.glob(['../../components/ui/*.vue', '../integrations/SegPills.vue', '../integrations/MiniDialog.vue', '../v4/SegTabs.vue', '../todo/TodoRow.vue', '../todo/ChecklistEditor.vue', '../writing-assistant/WritingPopover.vue', '../../interaction/*.ts', '../../lib/clipboard.ts', '../fitness/MuscleMap.vue', '../fitness/FitChart.vue', '../places/PlacePhoto.vue', '../fitness/three/Exercise3DViewer.vue'], {
  query: '?raw',
  import: 'default',
}) as Record<string, () => Promise<string>>
const srcKey = (file: string) => Object.keys(SOURCES).find((k) => k.endsWith('/' + file)) ?? ''

// ── live state for the previews ──
const seg = ref<'day' | 'week' | 'month'>('week')
const pills = ref<'list' | 'board'>('list')
const tabs = ref<'all' | 'unread' | 'done'>('all')
const sw = ref(true)
const sw2 = ref(false)
const liquid = ref(1)
const rows = reactive([
  { id: 'a', title: 'Review the launch checklist', done: false, sel: false },
  { id: 'b', title: 'Send the weekly update', done: true, sel: false },
])
const selecting = ref(false)
const kitTags = ref<string[]>(['work', 'design'])
const writing = useWriting()
const kitText = ref('Please reveiw the frontend intergration before tommorow.')
const kitMuscle = ref('')
const kit3d = ref(false)
const kitChecks = ref<TaskCheck[]>([
  { id: 'k1', t: 'Draft the notes', d: true },
  { id: 'k2', t: 'Get a review', d: false },
])
const kitSwipe = ref('Swipe this row (touch): left archives, right deletes')
const kitTreeSel = ref<string | null>(null)
const kitModel = ref('anthropic|claude-opus')
const KIT_MODELS = [
  { value: 'anthropic|claude-opus', label: 'Claude Opus', group: 'Claude' },
  { value: 'anthropic|claude-sonnet', label: 'Claude Sonnet', group: 'Claude' },
  { value: 'google|', label: 'GEMINI_API_KEY is not set', group: 'Gemini · not set up', disabled: true },
]
const kitPick = ref('')
const kitChecks2 = reactive({ a: true, b: false })
const BUBBLE_STATES: BubbleState[] = ['idle', 'listening', 'transcribing', 'understanding', 'thinking', 'searching', 'tools', 'artifact', 'streaming', 'completed', 'failed', 'cancelled']
const ORB_STATES: OrbActivity[] = ['idle', 'listening', 'understanding', 'processing', 'searching', 'explaining', 'speaking', 'executing', 'evaluating', 'waiting', 'retrying', 'completed', 'error']
const kitOrb = reactive({ state: 'processing' as OrbActivity, taps: 0 })
const kitGauge = ref(64)
const kitBubble = reactive({ provider: 'anthropic', state: 'thinking' as BubbleState, taps: 0 })
const kitSandbox = sandboxDoc(
  '<button id="b" style="font:inherit;padding:6px 12px">Count: 0</button><p id="p" style="font:13px system-ui;opacity:.7"></p>' +
    '<script>let n=0;b.onclick=()=>b.textContent="Count: "+(++n);' +
    'let c="cookies blocked";try{document.cookie="x=1";if(document.cookie)c="cookies open"}catch(e){}' +
    'let s="storage blocked";try{localStorage.length;s="storage open"}catch(e){}' +
    'p.textContent=c+" · "+s</' + 'script>',
)
const kitTree = (() => {
  const D = Array.from({ length: 10 }, (_, i) => 'm' + i)
  const H: Record<string, string[]> = {
    main: D,
    develop: ['v2', 'v1', ...D.slice(1)],
    'feat/glass': ['g1', 'v2', 'v1', ...D.slice(1)],
    'fix/retry': ['r1', ...D.slice(3)],
  }
  return buildBranchTree('main', Object.keys(H).map((n) => ({ name: n, sha: H[n][0], protected: n === 'main' })), H)
})()
const rowModel = (r: (typeof rows)[number]): TodoRowModel => ({
  key: r.id,
  isTask: true,
  title: r.title,
  desc: r.done ? '' : 'Swipe right to complete, left to delete · long-press to select',
  done: r.done,
  time: r.done ? 'Done 9:40am' : '4:00pm',
  tags: [{ name: 'work', c: 'var(--accent)' }],
  notes: '',
  rem: null,
  rolled: false,
  rolledL: '',
  stat: '',
  statC: '',
  strike: r.done ? 'line-through' : 'none',
  tc: r.done ? 'var(--text3)' : 'var(--text)',
  ring: r.done ? 'var(--accent)' : 'var(--text3)',
  fill: r.done ? 'var(--accent)' : 'transparent',
  bell: '',
  recB: false,
  chk: r.done ? 'Mark as not done' : 'Mark as done',
  bubState: 'idle',
  bubL: 'Ask Bubbles',
  sel: selecting.value ? (r.sel ? 'on' : 'off') : null,
  toggle: () => (r.done = !r.done),
  open: () => (selecting.value ? (r.sel = !r.sel) : ui.toast('Opens the task', 'open_in_full')),
  hold: () => {
    selecting.value = true
    r.sel = true
  },
  menu: (e) => ui.openMenu(e, [{ icon: 'open_in_full', label: 'Open details' }, { sep: true }, { icon: 'delete', label: 'Delete task', danger: true }]),
  swipe: {
    right: { icon: r.done ? 'replay' : 'check', label: r.done ? 'Reopen' : 'Complete', color: r.done ? 'var(--text3)' : 'var(--ok)', run: () => (r.done = !r.done) },
    left: { icon: 'delete', label: 'Delete', color: 'var(--bad)', away: true, run: () => ui.toast('Deleted (example)', 'delete', () => ui.toast('Restored', 'undo')) },
  },
})

const TOKENS = ['--bg', '--glass', '--glass-strong', '--fill', '--hover', '--sep', '--text', '--text2', '--text3', '--accent', '--accent-soft', '--on-accent', '--ok', '--warn', '--bad']
const tokenValues = ref<Record<string, string>>({})
const root = ref<HTMLElement | null>(null)
function readTokens() {
  const cs = root.value ? getComputedStyle(root.value) : null
  if (cs) tokenValues.value = Object.fromEntries(TOKENS.map((t) => [t, cs.getPropertyValue(t).trim()]))
}
onMounted(readTokens)
const themeName = computed(() => theme.theme.id)

type Group = 'Foundations' | 'Forms' | 'Components' | 'Patterns' | 'Reference'
interface Entry {
  id: string
  title: string
  what: string
  usage: string
  file?: string
  group?: Group
  /** names in the component map shown as "Where it's used" */
  map?: string[]
}
const ENTRIES: Entry[] = [
  { id: 'themes', title: 'Themes', what: 'Every theme Spasta ships. A theme sets the background, glass, text and accent; components never pick colours themselves, so everything here and in the app follows the theme. Tap one to use it (it is your real theme setting, synced like the Theme dialog).', usage: `// the active theme's tokens are CSS variables on the app root\nconst theme = useTheme()\ntheme.patch({ id: 'midnight' })\n// presets: theme/themes.ts (THEMES), engine: theme/engine.ts` },
  { id: 'type', title: 'Type', what: 'One family (the theme\u2019s), a few sizes in em so dialogs and rows scale together. Headings 650\u2013680 weight, body 400\u2013550, secondary text --text2, hints --text3. Material Symbols Rounded for icons (.ms), sized with text-[Npx].', usage: `<h1 class="text-[1.3em] font-[650]">Title</h1>\n<p class="text-[.88em] text-text2">Secondary</p>\n<span class="text-[.76em] text-text3">Hint</span>\n<span class="ms text-[20px]">search</span>` },
  { id: 'tokens', title: 'Tokens', what: 'Every colour, radius and surface comes from CSS variables the theme engine sets (theme/engine.ts). Never hard-code a colour.', usage: `<div class="bg-glass-strong text-text rounded-r1 border border-sep">…</div>\n<span style="color: var(--text3)">muted</span>\n\n<!-- radius: rounded-r1 (panels) · rounded-r2 (cards) · rounded-r3 (controls) -->` },
  { id: 'glass', title: 'Glass surfaces', what: 'Clear liquid glass for chrome. .glass for panels, .glass-strong for dialogs and floating bars. Glass inside glass never blurs twice.', usage: `<main class="glass rounded-r1">…</main>\n<div class="glass-strong rounded-r2">…</div>` },
  { id: 'buttons', title: 'Buttons', what: 'Class recipes, not a component: one primary pill per area, quiet fill pills for the rest, round icon buttons in headers.', usage: `<!-- primary -->\n<button class="h-9 rounded-[18px] border-0 bg-accent px-4 font-[650] text-on-accent">Save</button>\n<!-- secondary -->\n<button class="h-9 rounded-[18px] border-0 bg-fill px-4 font-[550] text-text">Cancel</button>\n<!-- icon -->\n<button aria-label="Close" class="grid h-[34px] w-[34px] place-items-center rounded-full border-0 bg-fill text-text2">\n  <span class="ms text-[20px]">close</span>\n</button>` },
  { id: 'segmented', title: 'SegmentedControl', what: 'Pick one of a few options. The selection is one glass knob that glides (LiquidIndicator).', file: 'SegmentedControl.vue', usage: `<SegmentedControl\n  v-model="view"\n  label="View"\n  :options="[{ k: 'day', l: 'Day' }, { k: 'week', l: 'Week' }, { k: 'month', l: 'Month' }]"\n/>` },
  { id: 'segpills', title: 'SegPills · SegTabs', what: 'Compact switchers for panes inside dialogs. Same gliding knob.', file: 'SegPills.vue', usage: `<SegPills v-model="pane" :options="[{ k: 'list', l: 'List' }, { k: 'board', l: 'Board' }]" label="Layout" />\n<SegTabs v-model="filter" :options="[{ k: 'all', l: 'All' }, { k: 'unread', l: 'Unread' }]" label="Filter" />` },
  { id: 'liquid', title: 'LiquidIndicator', what: 'The shared selection drop behind any row of tabs. Put it first inside a container with class "has-liquid relative"; it follows aria-selected / aria-checked / data-active. Variants: accent (tab bar), glass (segments), solid (date strip).', file: 'LiquidIndicator.vue', usage: `<div role="tablist" class="has-liquid relative flex gap-1 rounded-xl bg-fill p-1">\n  <LiquidIndicator variant="solid" />\n  <button v-for="(t, i) in tabs" role="tab" :aria-selected="i === sel" @click="sel = i">{{ t }}</button>\n</div>` },
  { id: 'switch', title: 'SwitchToggle', what: 'On / off settings. The knob widens while pressed, like iOS.', file: 'SwitchToggle.vue', usage: `<SwitchToggle v-model="enabled" label="Sound" />` },
  { id: 'row', title: 'TodoRow', what: 'One list row. Swipe right to complete, left to delete, long-press to select (touch); the round control marks done, the square box appears while selecting.', file: 'TodoRow.vue', usage: `<TodoRow :r="{ key, title, done, toggle, open, menu, hold, sel, swipe: { right, left }, … }" />` },
  { id: 'tagnew', title: 'TagCreate', what: 'The "New tag" chip in the task dialogs: tap, type, Enter creates the tag (cleaned by lib/tags.ts, same name in another case reuses the existing tag). The parent adds it to the workspace and applies it.', file: 'TagCreate.vue', usage: `<TagCreate :existing="ws.tags.map((g) => g.id)" @create="(name) => { ws.ensureTag(name); tags.push(name) }" />` },
  { id: 'writing', title: 'Writing assistant', what: 'Opt an editor in with v-writing (explicit, never global). Suggestions are underlined without touching the text (a mirror layer for inputs and textareas, the CSS Custom Highlight API for rich editors); tap one for the popover (WritingPopover) with Accept and Dismiss. Nothing changes until Accept; Undo reverts only that change. Typing /autocorrect (then Enter or space) in a task or note approves every spelling and grammar fix in that record at once, with one Undo. The button at the field corner checks now and offers rewrites. Needs Settings → Bubbles and AI → Writing assistant, and an Aureon server with the writing endpoint (docs/writing-assistant-api.md).', file: 'WritingPopover.vue', usage: `<textarea v-model="desc" v-writing="{ id: \`task:\${t.id}:desc\` }" />\n<input :value="n.title" v-writing="{ id: \`note:\${n.id}:title\` }" @input="setTitle" />\n<div contenteditable v-writing="{ id: \`note:\${n.id}:body\` }" />\n<!-- Markdown source keeps its syntax and code untouched -->\n<textarea v-writing="{ id: 'note:1:md', format: 'markdown' }" />` },
  { id: 'checklist', title: 'ChecklistEditor', what: 'A task\u2019s checklist: tick, edit in place, remove; Enter in the add field adds and stays there, Enter in an item adds one below, Backspace in an empty item removes it. Stored on the task as checklist: { id, t, d }[]; the row shows 2/5.', file: 'ChecklistEditor.vue', usage: `<ChecklistEditor :model-value="t.checklist || []" @update:model-value="(v) => ws.updTask(t.id, { checklist: v })" />` },
  { id: 'branchtree', title: 'BranchTree', what: 'A repository\u2019s branches drawn as a growing tree: the default branch is the trunk, each branch a limb from where it forked (a branch made from another grows off that limb), with how far ahead and behind it is. Tap or Enter selects a leaf. buildBranchTree (branchTree.ts) works it out from each branch\u2019s recent commits; motion stops for reduced motion.', file: 'BranchTree.vue', usage: `<BranchTree :nodes="buildBranchTree(def, branches, commitsByBranch)" :selected="sel" :pending="pendingDeletes" @select="(n) => (sel = n)" />` },
  { id: 'swiperow', title: 'SwipeRow', what: 'Swipe a row sideways on touch to run an action (the todo rows\u2019 gesture, for any list): left when the finger moves left, right when it moves right. A haptic tick past the threshold; a flick commits too; away slides the row out first. A mouse never swipes, the screen edge stays with the back swipe, vertical moves scroll. Used by the notes list (left archive, right delete) and the branch list (left archive, right delete \u2192 confirmation).', file: 'SwipeRow.vue', usage: `<SwipeRow\n  :left="{ icon: 'archive', label: 'Archive', color: 'color-mix(in oklch, var(--accent) 62%, black)', away: true, run: archive }"\n  :right="{ icon: 'delete', label: 'Delete', color: 'var(--bad)', away: true, run: remove }"\n  :disabled="selecting"\n>\n  <div class="row">…</div>\n</SwipeRow>` },
  { id: 'menuselect', title: 'MenuSelect', what: 'Pick one value: the app menu with a check on the current choice, never the browser\u2019s <select>. Options can carry an icon, a group (a heading in the menu) and be disabled with a reason. variant "field" sits in forms (the .field size); variant "chip" sits in headers and toolbars.', file: 'MenuSelect.vue', usage: `<MenuSelect v-model="projectId" label="Project" :options="[{ value: '', label: 'None' }, ...projects.map((p) => ({ value: p.id, label: p.title, icon: 'folder_special' }))]" />\n<MenuSelect v-model="model" variant="chip" label="Model" :options="models">\n  <template #lead><ProviderLogo :provider="p.provider" :size="15" /></template>\n</MenuSelect>` },
  { id: 'checkbox', title: 'CheckBox', what: 'The app\u2019s checkbox (the rounded square of selection mode), never the browser\u2019s. The whole row toggles; put the text in the slot, or pass label when the text is elsewhere.', file: 'CheckBox.vue', usage: `<CheckBox v-model="t.keep" :label="\`Keep task \${t.title}\`" />\n<CheckBox v-model="t.remind" :disabled="!t.date">Reminder on {{ day }}</CheckBox>` },
  { id: 'aibubble', title: 'AIActivityBubble', what: 'The AI activity indicator of Chat and the Trip Assistant: a ThinkingOrb (the thinking-orbs engine on its contrast plate) tinted in the responding provider\u2019s colour, with the provider\u2019s logo as a badge. States come only from stream events (listening, transcribing, understanding, thinking, searching, tools, artifact, streaming, completed, failed, cancelled). Renders only while active, pauses off screen and in hidden tabs, one still frame with reduced motion; fixed size, so it never shifts layout. Click opens the activity panel.', file: 'AIActivityBubble.vue', usage: `<AIActivityBubble :provider="p.provider" :state="p.activity" :label="modelName" :elapsed="'3.2 s'" @open="showActivity = true" />\n\n// states: idle listening transcribing understanding thinking searching\n//         tools artifact streaming completed failed cancelled` },
  { id: 'orb', title: 'ThinkingOrb', what: 'Thinking Orbs (npm thinking-orbs, MIT, Jakub Antalik): a dotted orb drawn on a canvas that shows what an AI activity is doing. Only the package\u2019s framework-free engine is imported (never its React component). The library\u2019s own grey ink is drawn on a contrast plate (dark or light with the theme) so particles stay visible on any glass; its hand-tuned 20, 32 and 64 px designs are chosen by display size; crisp up to 3\u00d7 pixel density. Sixteen activity states map onto the nine motions; only outcomes are tinted (retrying, done, error), plus an optional provider colour (provider prop). Short crossfade between states. States must come from real events (a request, a recording, a tool call, a code run), never a guess. Click opens the parent\u2019s activity panel. Pauses off screen, in background tabs and with paused; one still frame with reduced motion. Used by Learning, the course builder and (through AIActivityBubble) Chat and the Trip Assistant.', file: 'ThinkingOrb.vue', usage: `<ThinkingOrb :state="orbState" :size="64" label="Learning activity" @open="ui.open('learnActivity')" />\n<ThinkingOrb state="completed" :size="40" :interactive="false" />\n\n// states: idle listening understanding thinking processing searching generating explaining\n//         speaking executing evaluating validating waiting retrying completed error\n<ThinkingOrb state="generating" provider="anthropic" :size="72" />` },
  { id: 'gauge', title: 'Gauge', what: 'Gauge UI (gauge-ui.dev, MIT, Thordur) for Vue: composable SVG gauge primitives. Gauge UI ships React files through a shadcn registry, which a Vue app cannot install, so its geometry, spring and tween files are used unchanged and the React parts are ported (components/ui/gauge, licence kept). Parts: Gauge (round) or LinearGauge (bar), GaugeTrack, GaugeArc, GaugeTicks, GaugeText, GaugeValue. Values animate with a spring; reduced motion snaps. Theme colours only. Add role="meter" and a label on the wrapper. Feed it measured values only: with no data, show the track and say so, never 0%. The values below are examples on this page only.', file: 'gauge/index.ts', usage: `<div role="meter" aria-label="Coding accuracy" :aria-valuenow="72">\n  <Gauge :value="72" :start-angle="50" :end-angle="310" :radius="80" :padding="14" fit="content" transition>\n    <GaugeTrack :width="14" color="var(--text3)" :opacity="0.22" />\n    <GaugeArc :width="14" color="var(--accent)" />\n    <GaugeValue :font-size="34" :format="(v) => Math.round(v) + '%'" />\n  </Gauge>\n</div>\n<LinearGauge :value="40" :length="300" :padding="10"><GaugeTrack :width="10" /><GaugeArc :width="10" color="var(--accent)" /></LinearGauge>` },
  { id: 'zoomstage', title: 'ZoomStage', what: 'A stage that zooms and pans: the + / \u2212 / fit buttons, Ctrl or \u2318 with the wheel (or a trackpad pinch) to zoom at the pointer, drag to pan once zoomed, and + / \u2212 / 0 / arrows when it has focus. A plain wheel or swipe keeps scrolling the page, so it never traps it. Transform only, no layout change. Used by the Learning playground for its simulations.', file: 'ZoomStage.vue', usage: `<ZoomStage label="Event loop" class="min-h-[280px]">\n  <EventLoopView :s="step.state" />\n</ZoomStage>` },
  { id: 'providerlogo', title: 'ProviderLogo', what: 'Small original marks for each AI provider (not the vendors\u2019 logos), with an accessible name. Unknown providers get a neutral ring.', file: 'ProviderLogo.vue', usage: `<ProviderLogo provider="anthropic" :size="20" />\n<ProviderLogo provider="google" label="Gemini 2.5 Pro" />` },
  { id: 'sandbox', title: 'SandboxFrame', what: 'Runs generated web content (artifacts) in public/sandbox.html inside sandbox="allow-scripts" without allow-same-origin: an opaque origin with no Astra cookies, storage, credentials or parent page, and a CSP with no network. The document arrives by postMessage. If the server does not serve /sandbox.html with its own headers yet, it says so instead of showing a blank frame.', file: 'SandboxFrame.vue', usage: `<SandboxFrame :doc="sandboxDoc(html, { full: true })" title="Counter app preview" />` },
  { id: 'musclemap', title: 'MuscleMap', what: 'Front and back body outline (Spasta\u2019s own drawing, no photos) that colours the 17 muscle groups: primary in the accent, secondary lighter, or a heat map from counts (sets per muscle). Interactive mode makes each muscle a button (keyboard and screen reader too) and emits pick. Theme colours only; still for reduced motion. Used by the Fitness library, exercise detail, workout and dashboard.', file: 'MuscleMap.vue', usage: `<MuscleMap :primary="['chest']" :secondary="['triceps', 'shoulders']" :size="140" />\n<MuscleMap :counts="{ chest: 9, quadriceps: 6 }" />\n<MuscleMap interactive :selected="muscle" @pick="(m) => (muscle = m)" />` },
  { id: 'fitchart', title: 'FitChart', what: 'One series, bars or a line, sized to its container: thin marks, a recessive grid, the value on hover or keyboard focus, and a screen-reader table of every point. Shows its empty text instead of a fake chart when there is nothing recorded. Used for weekly training, strength progression and bodyweight. The values below are examples on this page only.', file: 'FitChart.vue', usage: `<FitChart title="Workouts per week" :points="weeks.map((w) => ({ label: w.week_start.slice(5), value: w.sessions, tip: w.sessions + ' workouts' }))" />\n<FitChart kind="line" title="Bodyweight" :points="pts" empty="No weigh-ins yet" />` },
  { id: 'carousel', title: 'Carousel', what: 'A sideways row of cards with snap points: a native scroller (touch swipes, trackpads), Previous / Next buttons on pointer devices, \u2190 \u2192 between cards from the keyboard, Home / End. Vertical swipes stay with the page, and the row is data-sheet-nodrag so a sideways swipe in a bottom sheet never drags the sheet. snap="center" makes a gallery (go(i) for dots). Used by Places (dashboard rows, trip days, photo galleries, suggestions).', file: 'Carousel.vue', usage: `<Carousel label="Saved places" :count="list.length">\n  <PlaceCard v-for="p in list" :key="p.id" data-snap :p="p" />\n</Carousel>\n<Carousel ref="gal" label="Photos" snap="center" :gap="0" @index="(i) => (cur = i)">\u2026</Carousel>` },
  { id: 'placephoto', title: 'PlacePhoto', what: 'A photo whose box is sized before it loads (aspect ratio, no layout jump), lazy and async. A quiet shimmer only while a real image loads; with no photo or a failed one, the category icon on a tint (never a stock image). credit shows the attribution the provider requires (Google author, Commons author and licence) on the photo. The examples below have no image on purpose.', file: 'PlacePhoto.vue', usage: `<PlacePhoto :src="pl.photoUrl(p, 0, 640)" :alt="p.name" :category="p.category" :credit="p.photos[0]?.attribution" ratio="4 / 3" />` },
  { id: 'viewer3d', title: 'Exercise3DViewer', what: 'A 360\u00b0 interactive 3D view of one exercise: Spasta\u2019s own rigged figure (built in Blender, tools/fitness3d) performing the movement, with the exercise\u2019s catalogue muscles in the accent (primary) and a lighter accent (secondary). Drag to orbit, pinch or scroll to zoom, arrow keys turn, + / \u2212 zoom, Space plays, 0 resets; front, side and back views, 0.5\u00d7 / 1\u00d7 / 1.5\u00d7, auto-rotate and full screen. three.js loads only with a viewer; it renders only while something moves and stops off screen and in background tabs. Without WebGL it shows still frames. Every catalogue exercise has a movement (hand-made or a family clip shared by similar exercises; three/registry.ts, generated by tools/fitness3d/families.py); the legend names the movement played.', file: 'Exercise3DViewer.vue', usage: `<Exercise3DViewer :ex-ref="x.ref" :primary="x.primary" :secondary="x.secondary" :name="x.name" @unavailable="showMap = true" />\n<!-- compact, inside a workout card -->\n<Exercise3DViewer :ex-ref="b.ref" :primary="p" :secondary="s" compact :height="250" />\n\n// has a movement? (every catalogue exercise; custom ones never)\nhasMovement(ref)` },
  { id: 'scroll', title: 'ScrollArea', what: 'Scrolling body with soft edge fades and up / down arrows when there is more.', file: 'ScrollArea.vue', usage: `<ScrollArea content-class="flex flex-col gap-3 p-4">…long content…</ScrollArea>` },
  { id: 'dialogs', title: 'Dialogs', what: 'GlassDialog for full dialogs (a bottom sheet on phones), MiniDialog for small confirms. Register the name in stores/ui.ts and DialogHost; open with ui.open(name, props). Back / edge swipe closes the top one. On phones the sheet has a grip (SheetGrip + useSheetDrag in interaction/sheetDrag.ts): drag down to close, up to expand, tap to toggle; the header drags too. Custom sheets add the same two lines.', file: 'GlassDialog.vue', usage: `<GlassDialog name="sync" label="Connections" icon="cloud_sync" size="M">\n  …\n  <template #footer="{ close }"><button @click="close">Done</button></template>\n</GlassDialog>\n\n// open it\nui.open('sync')

// a hand-built sheet
const drag = useSheetDrag({ panel, enabled: () => ui.mobile, expandable: () => true, onClose })
<div ref="panel" role="dialog" class="relative …">
  <SheetGrip v-if="ui.mobile" :drag="drag" expandable />
  <header class="touch-none" v-on="drag.head">…</header>` },
  { id: 'feedback', title: 'Toast · menu', what: 'ui.toast(message, icon, undo?) for results (with Undo for anything destructive); ui.openMenu(event, items) for row and toolbar menus.', usage: `ui.toast('Task deleted', 'delete', () => restore())\nui.openMenu(e, [\n  { icon: 'open_in_full', label: 'Open details', run: open },\n  { sep: true },\n  { icon: 'delete', label: 'Delete', danger: true, run: remove },\n])` },
  { id: 'fields', title: 'Fields', what: 'Text, multi-line, search, date and time inputs. Forms use .field (42px, filled, accent border on focus) with a .label above; textareas add height: auto. Search is the filled pill with an icon. On touch, inputs are 16px so iOS never zooms. Labels are real <label>s.', usage: `<label class="flex flex-col gap-1.5">\n  <span class="label">Title</span>\n  <input v-model="title" class="field" autocomplete="off" />\n</label>\n<textarea v-model="desc" rows="3" class="field !h-auto py-2.5" />\n<label class="flex h-10 items-center gap-2 rounded-xl bg-fill px-3">\n  <span class="ms text-[19px] text-text3">search</span>\n  <input v-model="q" type="search" class="min-w-0 flex-1 border-0 bg-transparent" />\n</label>` },
  { id: 'keyboard', title: 'Keyboard', what: 'Every row of tabs takes the keyboard (v-roving, interaction/roving.ts): Tab enters the row on the selected item, \u2190 \u2192 (\u2191 \u2193) move and select, Home / End jump to the ends. The main tabs also open with Alt+1\u2026Alt+8 from anywhere (not while a dialog is open). New tab rows add v-roving to their container; SegmentedControl, SegPills and SegTabs already have it.', file: 'roving.ts', usage: `<div v-roving role="tablist" aria-label="View">\n  <button v-for="t in tabs" role="tab" :aria-selected="t.k === sel" @click="sel = t.k">{{ t.l }}</button>\n</div>` },
  { id: 'swipetabs', title: 'Swiping tabs', what: 'On phones a row of tabs that is wider than the screen scrolls sideways under the finger, with no arrows, and keeps the selected tab in view (v-roving). v-swipe-tabs on the content (interaction/swipeTabs.ts) also changes the tab with a sideways swipe: give it the row\u2019s aria-label. It leaves alone the screen edges, fields, canvases, rows that scroll sideways and SwipeRow; mark other content that needs its own sideways gesture data-no-tab-swipe.', file: 'swipeTabs.ts', usage: `<SegPills v-model="section" :options="SECTIONS" label="Fitness sections" />\n<div v-swipe-tabs="'Fitness sections'">\u2026the section\u2026</div>` },
  { id: 'interaction', title: 'Touch, motion and the browser', what: 'Press feedback, springs and transitions are app-wide (interaction/). The browser never fills app fields (autofill.ts) and copies happen inside the tap (lib/clipboard.ts). See CLAUDE.md.', file: 'autofill.ts', usage: `// press feedback: automatic on buttons, role=tab/switch, .pressable\n// copy a value that is still loading, on iPhone too\ncopyText(fetchValue())\n// a field that may be autofilled (login only)\n<input autocomplete="current-password" />` },
  { id: 'map', title: 'Component map', what: 'Where every shared component, global style class, directive and UI call is used, read from the source when the app is built (component-map.ts), so it is always current. Before building something new, search here: if it exists, reuse it; if a screen still uses a one-off, move it onto the shared piece.', usage: `// in code: import map from 'virtual:component-map'\n// each item: { name, kind, file, uses: [{ file, n }] }` },
]
const GROUP: Record<string, Group> = {
  themes: 'Foundations', tokens: 'Foundations', type: 'Foundations', glass: 'Foundations',
  buttons: 'Forms', fields: 'Forms', menuselect: 'Forms', checkbox: 'Forms', segmented: 'Forms', segpills: 'Forms', switch: 'Forms', tagnew: 'Forms', writing: 'Forms',
  liquid: 'Components', row: 'Components', checklist: 'Components', branchtree: 'Components', swiperow: 'Components', aibubble: 'Components', orb: 'Components', gauge: 'Components', zoomstage: 'Components', providerlogo: 'Components', musclemap: 'Components', fitchart: 'Components', carousel: 'Components', placephoto: 'Components', viewer3d: 'Components', sandbox: 'Components', scroll: 'Components',
  dialogs: 'Patterns', feedback: 'Patterns', keyboard: 'Patterns', swipetabs: 'Patterns', interaction: 'Patterns',
  map: 'Reference',
}
const MAPS: Record<string, string[]> = {
  glass: ['.glass', '.glass-strong'], buttons: ['.btn', '.btn-primary', '.btn-quiet', '.btn-danger', '.icon-btn'], fields: ['.field', '.label'],
  menuselect: ['MenuSelect'], checkbox: ['CheckBox'], segmented: ['SegmentedControl'], segpills: ['SegPills', 'SegTabs'], switch: ['SwitchToggle'], tagnew: ['TagCreate'],
  writing: ['v-writing', 'WritingPopover'], liquid: ['LiquidIndicator'], row: ['TodoRow'], checklist: ['ChecklistEditor'], branchtree: ['BranchTree'], swiperow: ['SwipeRow'],
  aibubble: ['AIActivityBubble'], orb: ['ThinkingOrb'], gauge: ['Gauge', 'LinearGauge'], zoomstage: ['ZoomStage'], providerlogo: ['ProviderLogo'], musclemap: ['MuscleMap'], fitchart: ['FitChart'], carousel: ['Carousel'], placephoto: ['PlacePhoto'], viewer3d: ['Exercise3DViewer'], sandbox: ['SandboxFrame'], scroll: ['ScrollArea'], dialogs: ['GlassDialog', 'MiniDialog', 'SheetGrip', 'ui.open (dialogs)'],
  feedback: ['ui.toast', 'ui.openMenu'], keyboard: ['v-roving'], swipetabs: ['v-swipe-tabs'], interaction: ['copyText'],
}
for (const e of ENTRIES) {
  e.group = GROUP[e.id] ?? 'Components'
  e.map = MAPS[e.id]
}
const GROUPS: Group[] = ['Foundations', 'Forms', 'Components', 'Patterns', 'Reference']
const ORDERED = computed(() => GROUPS.flatMap((g) => ENTRIES.filter((e) => e.group === g)))

/* ── component map ── */
const mapBy = new Map(COMPONENT_MAP.map((m) => [m.name, m]))
const usesOf = (names?: string[]) => (names ?? []).map((n) => mapBy.get(n)).filter((m): m is (typeof COMPONENT_MAP)[number] => !!m)
const showUses = reactive<Record<string, boolean>>({})
const mapQ = ref('')
const mapKind = ref<'all' | 'component' | 'class' | 'directive' | 'api'>('all')
const mapOpen = reactive<Record<string, boolean>>({})
const mapRows = computed(() => {
  const q = mapQ.value.trim().toLowerCase()
  return COMPONENT_MAP.filter((m) => (mapKind.value === 'all' || m.kind === mapKind.value) && (!q || m.name.toLowerCase().includes(q) || m.uses.some((u) => u.file.toLowerCase().includes(q))))
})
const KIND_L = { component: 'Component', class: 'Class', directive: 'Directive', api: 'UI call' } as const

/* ── themes ── */
const THEME_LIST = Object.entries(THEMES).map(([id, t]) => ({ id, name: t.name, dark: t.dark, bg: t.bg, wall: t.wall && t.wall !== 'none' ? t.wall : '', glass: `rgba(${t.g}, ${t.a ?? 0.55})`, text: `rgb(${t.t})`, acc: t.acc, on: t.on ?? '#fff' }))
function useTheme_(id: string) {
  theme.patch({ id })
  ui.toast(`Theme: ${THEMES[id]?.name ?? id}`, 'palette')
  setTimeout(readTokens, 60)
}
/* ── fields demo ── */
const fDemo = reactive({ title: 'Quarterly review', desc: '', q: '', date: '', time: '' })

const open = reactive<Record<string, string | null>>({})
const loading = reactive<Record<string, boolean>>({})
async function toggleSource(e: Entry) {
  if (!e.file) return
  if (open[e.id] != null) return void (open[e.id] = null)
  loading[e.id] = true
  try {
    const load = SOURCES[srcKey(e.file)]
    open[e.id] = load ? await load() : 'Source not found'
  } finally {
    loading[e.id] = false
  }
}
async function copy(text: string, what: string) {
  const ok = await copyText(text)
  ui.toast(ok ? `Copied ${what}` : 'Couldn’t copy on this device', ok ? 'content_copy' : 'error')
}
const back = () => {
  history.pushState(null, '', '/')
  location.reload()
}
</script>

<template>
  <div ref="root" class="uikit relative z-[1] mx-auto flex h-full max-w-[1240px] flex-col">
    <header class="flex flex-none items-center gap-3 px-1 pb-3 pt-1">
      <button class="grid h-[34px] w-[34px] flex-none place-items-center rounded-full border-0 bg-fill text-text2" aria-label="Back to Astra" data-tip="Back to Astra" @click="back">
        <span class="ms text-[20px]">arrow_back</span>
      </button>
      <div class="flex min-w-0 flex-1 flex-col">
        <h1 class="m-0 text-[1.3em] font-[650]">Spasta design system</h1>
        <span class="truncate text-[.8em] text-text3">Check here before building · live in the {{ themeName }} theme · examples only, nothing here touches your workspace</span>
      </div>
      <button class="btn btn-quiet flex-none" @click="ui.open('theme')"><span class="ms text-[18px]">palette</span><span class="max-sm:hidden">Theme settings</span></button>
    </header>

    <div class="flex min-h-0 flex-1 gap-4">
      <nav aria-label="Sections" class="glass hidden max-h-full w-[210px] flex-none flex-col gap-0.5 self-start overflow-y-auto rounded-r1 p-2 [scrollbar-width:none] md:flex">
        <template v-for="g in GROUPS" :key="g">
          <span class="px-3 pb-1 pt-2.5 text-[.72em] font-semibold text-text3">{{ g }}</span>
          <a v-for="e in ORDERED.filter((x) => x.group === g)" :key="e.id" :href="'#' + e.id" class="rounded-lg px-3 py-1.5 text-[.86em] text-text2 no-underline hover:bg-hover hover:text-text">{{ e.title }}</a>
        </template>
      </nav>

      <ScrollArea class="glass min-w-0 flex-1 rounded-r1" content-class="flex flex-col gap-4 p-4 md:p-6">
        <section v-for="e in ORDERED" :id="e.id" :key="e.id" class="flex scroll-mt-4 flex-col gap-3 border-b border-sep pb-6 last:border-0">
          <div class="flex flex-col gap-1">
            <span class="text-[.72em] font-semibold text-text3">{{ e.group }}</span>
            <h2 class="m-0 text-[1.08em] font-[650]">{{ e.title }}</h2>
            <p class="m-0 max-w-[720px] text-[.88em] leading-relaxed text-text2">{{ e.what }}</p>
          </div>

          <!-- live preview -->
          <div class="preview rounded-r2 border border-sep p-4">
            <div v-if="e.id === 'themes'" class="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2.5">
              <button
                v-for="t in THEME_LIST"
                :key="t.id"
                class="theme-card"
                :aria-pressed="theme.theme.id === t.id"
                :aria-label="`Use the ${t.name} theme`"
                :style="{ background: t.wall ? `${t.wall}, ${t.bg}` : t.bg, color: t.text }"
                @click="useTheme_(t.id)"
              >
                <span class="tc-glass" :style="{ background: t.glass }">
                  <span class="text-[.86em] font-[650]">{{ t.name }}</span>
                  <span class="text-[.7em] opacity-70">{{ t.dark ? 'Dark' : 'Light' }}</span>
                </span>
                <span class="flex items-center gap-1.5">
                  <span class="tc-acc" :style="{ background: t.acc, color: t.on }"><span class="ms text-[14px]">check</span></span>
                  <span class="h-3 w-8 rounded-full" :style="{ background: t.text, opacity: 0.6 }" />
                  <span class="flex-1" />
                  <span v-if="theme.theme.id === t.id" class="text-[.7em] font-[650]">In use</span>
                </span>
              </button>
            </div>
            <div v-else-if="e.id === 'type'" class="flex flex-col gap-2">
              <span class="text-[1.55em] font-[680] leading-tight">Page title · 1.55em 680</span>
              <span class="text-[1.08em] font-[650]">Section heading · 1.08em 650</span>
              <span class="text-[1em]">Body text · 1em 400 · the theme’s own font</span>
              <span class="text-[.88em] text-text2">Secondary text · .88em --text2</span>
              <span class="label">Label · .78em 600 (.label)</span>
              <span class="text-[.76em] text-text3">Hint · .76em --text3</span>
              <span class="flex items-center gap-3 text-text2"><span class="ms text-[20px]">search</span><span class="ms text-[20px]">add_task</span><span class="ms ms-fill text-[20px]">favorite</span><span class="font-mono text-[.8em]">.ms text-[20px] · .ms-fill</span></span>
            </div>
            <div v-else-if="e.id === 'fields'" class="grid max-w-[560px] gap-3 sm:grid-cols-2">
              <label class="flex flex-col gap-1.5 sm:col-span-2">
                <span class="label">Title</span>
                <input v-model="fDemo.title" class="field" autocomplete="off" />
              </label>
              <label class="flex flex-col gap-1.5 sm:col-span-2">
                <span class="label">Description</span>
                <textarea v-model="fDemo.desc" rows="3" class="field !h-auto py-2.5 leading-normal" placeholder="Optional" />
              </label>
              <label class="flex min-w-0 flex-col gap-1.5">
                <span class="label">Day</span>
                <input v-model="fDemo.date" type="date" class="field" />
              </label>
              <label class="flex min-w-0 flex-col gap-1.5">
                <span class="label">Time</span>
                <input v-model="fDemo.time" type="time" class="field" />
              </label>
              <label class="flex h-10 items-center gap-2 rounded-xl bg-fill px-3 sm:col-span-2">
                <span class="ms text-[19px] text-text3">search</span>
                <input v-model="fDemo.q" type="search" aria-label="Search (example)" placeholder="Search" autocomplete="off" class="min-w-0 flex-1 border-0 bg-transparent" />
              </label>
            </div>
            <div v-else-if="e.id === 'keyboard'" class="flex flex-col gap-3">
              <SegmentedControl v-model="seg" label="Keyboard demo" :options="[{ k: 'day', l: 'Day' }, { k: 'week', l: 'Week' }, { k: 'month', l: 'Month' }]" />
              <span class="text-[.84em] text-text2">Click a segment (or Tab to it), then use <kbd>←</kbd> <kbd>→</kbd> <kbd>Home</kbd> <kbd>End</kbd>. Main tabs: <kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>5</kbd>.</span>
            </div>
            <div v-else-if="e.id === 'map'" class="flex flex-col gap-3">
              <div class="flex flex-wrap items-center gap-2">
                <label class="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-xl bg-fill px-3">
                  <span class="ms text-[19px] text-text3">search</span>
                  <input v-model="mapQ" type="search" aria-label="Search the component map" placeholder="Component, class or file" autocomplete="off" class="min-w-0 flex-1 border-0 bg-transparent" />
                </label>
                <SegmentedControl v-model="mapKind" label="Kind" small :options="[{ k: 'all', l: 'All' }, { k: 'component', l: 'Components' }, { k: 'class', l: 'Classes' }, { k: 'directive', l: 'Directives' }, { k: 'api', l: 'UI calls' }]" />
              </div>
              <ul class="m-0 flex list-none flex-col p-0" aria-label="Component map">
                <li v-for="m in mapRows" :key="m.name" class="border-b border-sep last:border-0">
                  <button class="map-row" :aria-expanded="!!mapOpen[m.name]" @click="mapOpen[m.name] = !mapOpen[m.name]">
                    <span class="min-w-0 flex-1 truncate font-mono text-[.86em] text-text">{{ m.name }}</span>
                    <span class="chip cursor-default !h-6 !text-[.74em]">{{ KIND_L[m.kind] }}</span>
                    <span class="w-[88px] text-right text-[.8em]" :class="m.uses.length ? 'text-text2' : 'text-warn'">{{ m.uses.length ? m.uses.length + (m.uses.length === 1 ? ' file' : ' files') : 'unused' }}</span>
                    <span class="ms text-[18px] text-text3">{{ mapOpen[m.name] ? 'expand_less' : 'expand_more' }}</span>
                  </button>
                  <div v-if="mapOpen[m.name]" class="flex flex-col gap-0.5 pb-3 pl-2">
                    <span v-if="m.file" class="font-mono text-[.74em] text-text3">defined in src/{{ m.file }}</span>
                    <span v-for="u in m.uses" :key="u.file" class="font-mono text-[.78em] text-text2">src/{{ u.file }}<span class="text-text3"> × {{ u.n }}</span></span>
                    <span v-if="!m.uses.length" class="text-[.8em] text-text3">Not used by any screen yet.</span>
                  </div>
                </li>
              </ul>
            </div>
            <div v-else-if="e.id === 'tokens'" class="flex flex-col gap-4">
              <div class="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
                <button v-for="t in TOKENS" :key="t" class="flex items-center gap-2.5 rounded-xl border border-sep bg-transparent p-2 text-left" :data-tip="'Copy var(' + t + ')'" @click="copy(`var(${t})`, t)">
                  <span class="h-8 w-8 flex-none rounded-lg border border-sep" :style="{ background: `var(${t})` }" />
                  <span class="flex min-w-0 flex-col">
                    <span class="truncate font-mono text-[.76em] text-text">{{ t }}</span>
                    <span class="truncate font-mono text-[.7em] text-text3">{{ tokenValues[t] || '…' }}</span>
                  </span>
                </button>
              </div>
              <div class="flex flex-wrap items-end gap-3">
                <div v-for="r in ['r1', 'r2', 'r3']" :key="r" class="flex flex-col items-center gap-1.5">
                  <span class="h-14 w-20 border border-sep bg-fill" :class="'rounded-' + r" />
                  <span class="font-mono text-[.72em] text-text3">rounded-{{ r }}</span>
                </div>
              </div>
            </div>

            <div v-else-if="e.id === 'glass'" class="glass-demo flex flex-wrap gap-3 rounded-xl p-4">
              <div class="glass flex h-24 w-48 items-end rounded-r2 p-3 text-[.84em]">.glass</div>
              <div class="glass-strong flex h-24 w-48 items-end rounded-r2 p-3 text-[.84em]">.glass-strong</div>
            </div>

            <div v-else-if="e.id === 'buttons'" class="flex flex-wrap items-center gap-2.5">
              <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-4 font-[650] text-on-accent">Save</button>
              <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-fill px-4 font-[550] text-text">Cancel</button>
              <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-transparent px-3 font-semibold text-bad">Delete</button>
              <button aria-label="Close" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2"><span class="ms text-[20px]">close</span></button>
              <button aria-label="More" class="grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"><span class="ms text-[20px]">more_horiz</span></button>
              <kbd class="rounded-md border border-sep bg-fill px-1.5 py-0.5 font-mono text-[.74em] text-text2">esc</kbd>
            </div>

            <div v-else-if="e.id === 'segmented'" class="max-w-[360px]">
              <SegmentedControl v-model="seg" label="View" :options="[{ k: 'day', l: 'Day' }, { k: 'week', l: 'Week' }, { k: 'month', l: 'Month' }]" />
            </div>

            <div v-else-if="e.id === 'segpills'" class="flex flex-wrap items-center gap-4">
              <SegPills v-model="pills" label="Layout" :options="[{ k: 'list', l: 'List' }, { k: 'board', l: 'Board' }]" />
              <SegTabs v-model="tabs" label="Filter" :options="[{ k: 'all', l: 'All' }, { k: 'unread', l: 'Unread' }, { k: 'done', l: 'Done' }]" />
            </div>

            <div v-else-if="e.id === 'liquid'" class="flex flex-col gap-3">
              <div v-for="v in ['accent', 'glass', 'solid'] as const" :key="v" class="flex items-center gap-3">
                <span class="w-14 font-mono text-[.74em] text-text3">{{ v }}</span>
                <div role="tablist" :aria-label="v" class="has-liquid relative flex gap-1 rounded-xl bg-fill p-1">
                  <LiquidIndicator :variant="v" draggable />
                  <button
                    v-for="(t, i) in ['Mon', 'Tue', 'Wed', 'Thu']"
                    :key="t"
                    role="tab"
                    :aria-selected="i === liquid"
                    class="h-9 w-14 cursor-pointer rounded-[10px] border-0 bg-transparent text-[.84em] font-[550]"
                    :style="{ color: i === liquid ? (v === 'solid' ? 'var(--on-accent)' : v === 'accent' ? 'var(--accent)' : 'var(--text)') : 'var(--text2)' }"
                    @click="liquid = i"
                  >
                    {{ t }}
                  </button>
                </div>
              </div>
            </div>

            <div v-else-if="e.id === 'switch'" class="flex flex-col gap-2.5">
              <label class="flex max-w-[320px] items-center justify-between gap-3 text-[.9em]">Sound <SwitchToggle v-model="sw" label="Sound" /></label>
              <label class="flex max-w-[320px] items-center justify-between gap-3 text-[.9em]">Badge on reminders <SwitchToggle v-model="sw2" label="Badge on reminders" /></label>
            </div>

            <div v-else-if="e.id === 'row'" class="flex flex-col">
              <TodoRow v-for="r in rows" :key="r.id" :r="rowModel(r)" />
              <button v-if="selecting" class="mt-2 h-8 self-start rounded-2xl border-0 bg-fill px-3 text-[.82em] font-semibold text-accent" @click="(selecting = false), rows.forEach((x) => (x.sel = false))">Done selecting</button>
            </div>

            <div v-else-if="e.id === 'tagnew'" class="flex flex-wrap items-center gap-1.5">
              <span v-for="g in kitTags" :key="g" class="inline-flex h-7 items-center gap-[5px] rounded-[14px] bg-fill px-2.5 text-[.8em] font-[550]"><span class="h-[7px] w-[7px] rounded-full bg-accent" />{{ g }}</span>
              <TagCreate :existing="kitTags" @create="(n) => !kitTags.includes(n) && kitTags.push(n)" />
            </div>

            <div v-else-if="e.id === 'writing'" class="flex max-w-[460px] flex-col gap-2">
              <textarea v-model="kitText" v-writing="{ id: 'uikit:writing' }" aria-label="Writing assistant demo" rows="3" class="w-full resize-none rounded-r3 border border-sep bg-fill px-3 py-2.5 leading-normal" />
              <span class="text-[.78em] text-text3">{{ writing.on ? (writing.usable ? 'Press the button at the corner of the field, then Check.' : writing.cfg.reason || 'Connecting to Aureon…') : 'Turn on Settings → Bubbles and AI → Writing assistant to try it.' }}</span>
            </div>

            <div v-else-if="e.id === 'swiperow'" class="max-w-[420px] overflow-hidden rounded-r2 border border-sep">
              <SwipeRow
                :left="{ icon: 'archive', label: 'Archive', color: 'color-mix(in oklch, var(--accent) 62%, black)', run: () => (kitSwipe = 'Archived · swipe again') }"
                :right="{ icon: 'delete', label: 'Delete', color: 'var(--bad)', run: () => (kitSwipe = 'Deleted · swipe again') }"
              >
                <div class="px-3.5 py-3 text-[.9em]">{{ kitSwipe }}</div>
              </SwipeRow>
            </div>
            <div v-else-if="e.id === 'menuselect'" class="flex max-w-[420px] flex-col gap-3">
              <MenuSelect v-model="kitPick" label="Project" placeholder="None" :options="[{ value: '', label: 'None', icon: 'block' }, { value: 'p1', label: 'Launch', icon: 'folder_special' }, { value: 'p2', label: 'Website', icon: 'folder_special' }]" />
              <MenuSelect v-model="kitModel" class="self-start" variant="chip" label="Model" :options="KIT_MODELS">
                <template #lead><ProviderLogo :provider="kitModel.split('|')[0]" :size="15" /></template>
              </MenuSelect>
            </div>
            <div v-else-if="e.id === 'checkbox'" class="flex flex-col items-start gap-3">
              <CheckBox v-model="kitChecks2.a">Keep this task</CheckBox>
              <CheckBox v-model="kitChecks2.b">Remind me</CheckBox>
              <CheckBox :model-value="false" disabled>Reminder (choose a day first)</CheckBox>
            </div>
            <div v-else-if="e.id === 'aibubble'" class="flex flex-col gap-3">
              <div class="flex items-center gap-3">
                <AIActivityBubble :provider="kitBubble.provider" :state="kitBubble.state" label="Demo" @open="kitBubble.taps++" />
                <span class="text-[.85em] text-text3">{{ kitBubble.taps ? `Opened ${kitBubble.taps}×` : 'Tap the bubble' }}</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="pv in ['anthropic', 'google', 'openai']" :key="pv" class="chip" :aria-pressed="kitBubble.provider === pv" @click="kitBubble.provider = pv"><ProviderLogo :provider="pv" :size="14" />{{ { anthropic: 'Claude', google: 'Gemini', openai: 'GPT' }[pv] }}</button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="st in BUBBLE_STATES" :key="st" class="chip" :aria-pressed="kitBubble.state === st" @click="kitBubble.state = st">{{ st }}</button>
              </div>
            </div>
            <div v-else-if="e.id === 'orb'" class="flex flex-col gap-3">
              <div class="flex items-center gap-3">
                <ThinkingOrb :state="kitOrb.state" :size="64" label="Demo" @open="kitOrb.taps++" />
                <ThinkingOrb :state="kitOrb.state" :size="32" :interactive="false" label="Demo, small" />
                <span class="text-[.85em] text-text3">{{ kitOrb.taps ? `Opened ${kitOrb.taps}×` : 'Tap the orb' }}</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="st in ORB_STATES" :key="st" class="chip" :aria-pressed="kitOrb.state === st" @click="kitOrb.state = st">{{ st }}</button>
              </div>
            </div>
            <div v-else-if="e.id === 'gauge'" class="flex max-w-[560px] flex-col gap-3">
              <div class="flex flex-wrap items-center gap-6">
                <div class="w-[140px]" role="meter" aria-label="Example gauge" :aria-valuenow="kitGauge" aria-valuemin="0" aria-valuemax="100">
                  <Gauge :value="kitGauge" :start-angle="50" :end-angle="310" :radius="80" :padding="14" fit="content" transition>
                    <GaugeTrack :width="14" color="var(--text3)" :opacity="0.22" />
                    <GaugeTicks :count="4" :length="5" :width="1.6" :offset="-17" color="var(--text3)" :opacity="0.5" />
                    <GaugeArc :width="14" color="var(--accent)" />
                    <GaugeValue :font-size="34" :y="6" color="var(--text)" :format="(v: number) => Math.round(v) + '%'" />
                  </Gauge>
                </div>
                <div class="min-w-[180px] flex-1" role="meter" aria-label="Example bar" :aria-valuenow="kitGauge" aria-valuemin="0" aria-valuemax="100">
                  <LinearGauge :value="kitGauge" :length="300" :padding="8" transition>
                    <GaugeTrack :width="10" color="var(--text3)" :opacity="0.22" />
                    <GaugeArc :width="10" color="var(--accent)" />
                  </LinearGauge>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="v in [0, 18, 64, 92, 100]" :key="v" class="chip" :aria-pressed="kitGauge === v" @click="kitGauge = v">{{ v }}%</button>
              </div>
            </div>
            <div v-else-if="e.id === 'zoomstage'" class="max-w-[520px]">
              <ZoomStage label="Example stage" class="h-[200px] rounded-r2 bg-fill">
                <div class="grid h-[200px] grid-cols-4 gap-2 p-3">
                  <div v-for="i in 8" :key="i" class="grid place-items-center rounded-r3 bg-accent-soft text-[.9em]">{{ i }}</div>
                </div>
              </ZoomStage>
            </div>
            <div v-else-if="e.id === 'providerlogo'" class="flex flex-wrap items-center gap-4">
              <span v-for="pv in ['anthropic', 'google', 'openai', 'other']" :key="pv" class="flex items-center gap-2 text-[.88em]"><ProviderLogo :provider="pv" :size="24" />{{ pv }}</span>
            </div>
            <div v-else-if="e.id === 'musclemap'" class="flex flex-wrap items-start gap-6">
              <MuscleMap :primary="['chest']" :secondary="['triceps', 'shoulders']" :size="130" />
              <MuscleMap interactive :selected="kitMuscle" :size="130" @pick="(m) => (kitMuscle = m)" />
              <p class="m-0 self-center text-[.86em] text-text2">Picked: {{ kitMuscle || 'none' }}</p>
            </div>
            <div v-else-if="e.id === 'fitchart'" class="grid max-w-[640px] gap-4 sm:grid-cols-2">
              <FitChart title="Example: workouts per week" :points="[3, 4, 2, 5, 4, 3].map((v, i) => ({ label: 'W' + (i + 1), value: v, tip: v + ' workouts' }))" />
              <FitChart kind="line" title="Example: top set" :points="[60, 62.5, 62.5, 65, 67.5].map((v, i) => ({ label: 'S' + (i + 1), value: v, tip: v + ' kg' }))" />
            </div>
            <div v-else-if="e.id === 'carousel'" class="max-w-[640px]">
              <Carousel label="Example cards" :count="8">
                <div v-for="i in 8" :key="i" data-snap class="grid h-[96px] w-[150px] place-items-center rounded-r2 bg-fill text-[.9em] text-text2">Card {{ i }}</div>
              </Carousel>
            </div>
            <div v-else-if="e.id === 'placephoto'" class="grid max-w-[520px] grid-cols-3 gap-3">
              <PlacePhoto :src="null" alt="" category="temple" rounded="rounded-r2" />
              <PlacePhoto :src="null" alt="" category="restaurant" rounded="rounded-r2" />
              <PlacePhoto :src="null" alt="" category="beach" ratio="1 / 1" rounded="rounded-r2" />
            </div>
            <div v-else-if="e.id === 'viewer3d'" class="max-w-[560px]">
              <Exercise3DViewer v-if="kit3d" ex-ref="cat:Barbell_Squat" :primary="['quadriceps']" :secondary="['calves', 'glutes', 'hamstrings', 'lower back']" name="Barbell Squat" :height="300" />
              <button v-else class="btn btn-quiet" @click="kit3d = true"><span class="ms text-[18px]">view_in_ar</span>Load the 3D demo (Barbell Squat, draft)</button>
            </div>
            <div v-else-if="e.id === 'sandbox'" class="h-[120px] max-w-[420px] overflow-hidden rounded-r2 border border-sep">
              <SandboxFrame :doc="kitSandbox" title="Sandbox demo" />
            </div>
            <div v-else-if="e.id === 'branchtree'" class="max-w-[520px]">
              <BranchTree :nodes="kitTree" :selected="kitTreeSel" :pending="{}" @select="(n: string) => (kitTreeSel = kitTreeSel === n ? null : n)" />
            </div>
            <div v-else-if="e.id === 'checklist'" class="max-w-[420px]">
              <ChecklistEditor v-model="kitChecks" />
            </div>

            <div v-else-if="e.id === 'scroll'" class="h-40 overflow-hidden rounded-xl border border-sep">
              <ScrollArea content-class="flex flex-col gap-2 p-3">
                <div v-for="n in 12" :key="n" class="rounded-lg bg-fill px-3 py-2 text-[.84em]">Row {{ n }}</div>
              </ScrollArea>
            </div>

            <div v-else-if="e.id === 'dialogs'" class="flex flex-wrap gap-2">
              <button class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text" @click="ui.open('search', { q: '' })">Open Search</button>
              <button class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text" @click="ui.open('theme')">Open Theme</button>
              <button class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text" @click="ui.open('syncLog')">Open Sync activity</button>
            </div>

            <div v-else-if="e.id === 'feedback'" class="flex flex-wrap gap-2">
              <button class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text" @click="ui.toast('Saved', 'check_circle')">Toast</button>
              <button class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text" @click="ui.toast('Task deleted', 'delete', () => ui.toast('Restored', 'undo'))">Toast with Undo</button>
              <button
                class="h-9 rounded-[18px] border-0 bg-fill px-4 text-[.86em] font-[550] text-text"
                @click="ui.openMenu($event, [{ icon: 'open_in_full', label: 'Open details' }, { icon: 'content_copy', label: 'Duplicate' }, { sep: true }, { icon: 'delete', label: 'Delete', danger: true }])"
              >
                Menu
              </button>
            </div>

            <div v-else-if="e.id === 'interaction'" class="flex flex-wrap items-center gap-3 text-[.86em] text-text2">
              <button class="pressable h-12 rounded-r2 border border-sep bg-fill px-5 font-[550] text-text">Press and hold me</button>
              <span>Presses compress and spring back; moving your finger cancels.</span>
            </div>
          </div>

          <!-- where it's used (component map) -->
          <div v-if="usesOf(e.map).length" class="flex flex-col gap-1.5">
            <button class="chip self-start" :aria-expanded="!!showUses[e.id]" @click="showUses[e.id] = !showUses[e.id]">
              <span class="ms text-[15px]">account_tree</span>Where it’s used · {{ usesOf(e.map).reduce((n, m) => n + m.uses.length, 0) }} files<span class="ms text-[16px]">{{ showUses[e.id] ? 'expand_less' : 'expand_more' }}</span>
            </button>
            <div v-if="showUses[e.id]" class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              <div v-for="m in usesOf(e.map)" :key="m.name" class="flex min-w-0 flex-col gap-0.5">
                <span class="font-mono text-[.8em] font-[650] text-text">{{ m.name }}</span>
                <span v-for="u in m.uses" :key="u.file" class="truncate font-mono text-[.74em] text-text2">src/{{ u.file }}<span class="text-text3"> × {{ u.n }}</span></span>
                <span v-if="!m.uses.length" class="text-[.76em] text-warn">unused</span>
              </div>
            </div>
          </div>

          <!-- code -->
          <div class="code rounded-r2 border border-sep">
            <div class="flex items-center gap-2 border-b border-sep px-3 py-1.5">
              <span class="text-[.76em] font-[550] text-text3">Usage</span>
              <span class="flex-1" />
              <button class="h-7 rounded-[14px] border-0 bg-transparent px-2.5 text-[.76em] font-[550] text-text2 hover:bg-hover" @click="copy(e.usage, e.title + ' usage')">
                <span class="ms align-[-3px] text-[15px]">content_copy</span> Copy
              </button>
              <button v-if="e.file" class="h-7 rounded-[14px] border-0 bg-transparent px-2.5 text-[.76em] font-[550] text-text2 hover:bg-hover" :aria-expanded="open[e.id] != null" @click="toggleSource(e)">
                <span class="ms align-[-3px] text-[15px]">code</span> {{ loading[e.id] ? 'Loading…' : open[e.id] != null ? 'Hide source' : 'Source · ' + e.file }}
              </button>
            </div>
            <pre class="m-0 overflow-x-auto p-3 font-mono text-[.78em] leading-relaxed text-text2"><code>{{ e.usage }}</code></pre>
            <div v-if="open[e.id] != null" class="border-t border-sep">
              <div class="flex items-center gap-2 px-3 py-1.5">
                <span class="font-mono text-[.74em] text-text3">{{ e.file }}</span>
                <span class="flex-1" />
                <button class="h-7 rounded-[14px] border-0 bg-transparent px-2.5 text-[.76em] font-[550] text-text2 hover:bg-hover" @click="copy(open[e.id]!, e.file!)">
                  <span class="ms align-[-3px] text-[15px]">content_copy</span> Copy source
                </button>
              </div>
              <pre class="m-0 max-h-[420px] overflow-auto px-3 pb-3 font-mono text-[.74em] leading-relaxed text-text2"><code>{{ open[e.id] }}</code></pre>
            </div>
          </div>
        </section>
      </ScrollArea>
    </div>
  </div>
</template>

<style scoped>
.preview {
  background: color-mix(in srgb, var(--fill) 50%, transparent);
}
.code {
  background: color-mix(in srgb, var(--bg) 55%, transparent);
}
/* a busy backdrop so the glass reads as glass */
.glass-demo {
  background:
    radial-gradient(60% 80% at 20% 20%, color-mix(in srgb, var(--accent) 45%, transparent), transparent 70%),
    radial-gradient(50% 70% at 85% 80%, color-mix(in srgb, var(--ok) 35%, transparent), transparent 70%),
    var(--fill);
}
.uikit :deep(pre) {
  tab-size: 2;
}
.chip[aria-pressed='true'] {
  background: var(--accent-soft);
  color: var(--accent);
}
.theme-card {
  display: flex;
  min-height: 112px;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  cursor: pointer;
  text-align: left;
}
.theme-card[aria-pressed='true'] {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.tc-glass {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 12px;
}
.tc-acc {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
}
.map-row {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: 10px;
  padding: 6px 4px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.map-row:hover {
  background: var(--hover);
}
kbd {
  padding: 1px 6px;
  border: 1px solid var(--sep);
  border-bottom-width: 2px;
  border-radius: 6px;
  background: var(--fill);
  font: 600 0.86em ui-monospace, monospace;
}
</style>
