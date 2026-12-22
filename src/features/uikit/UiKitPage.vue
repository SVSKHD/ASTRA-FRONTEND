<script setup lang="ts">
/**
 * /ui — the app's own components, live, with how to use them and their source.
 *
 * Rendered inside the app frame, so every preview uses the active theme, glass and fonts.
 * The examples use made-up labels; nothing here reads or changes your workspace.
 * Source files load only when opened (Vite ?raw), so this page costs the app nothing.
 */
import { computed, onMounted, reactive, ref } from 'vue'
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
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import SandboxFrame from '@/components/ui/SandboxFrame.vue'
import { sandboxDoc } from '@/features/artifacts/registry'
import { buildBranchTree } from '@/features/integrations/branchTree'
import type { TaskCheck } from '@/types'
import { useWriting } from '@/features/writing-assistant/engine'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'

const ui = useUi()
const theme = useTheme()

/** every component file, as text, loaded on demand */
const SOURCES = import.meta.glob(['../../components/ui/*.vue', '../integrations/SegPills.vue', '../integrations/MiniDialog.vue', '../v4/SegTabs.vue', '../todo/TodoRow.vue', '../todo/ChecklistEditor.vue', '../writing-assistant/WritingPopover.vue', '../../interaction/*.ts', '../../lib/clipboard.ts'], {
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

interface Entry {
  id: string
  title: string
  what: string
  usage: string
  file?: string
}
const ENTRIES: Entry[] = [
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
  { id: 'aibubble', title: 'AIActivityBubble', what: 'What an AI is doing right now, in the provider\u2019s colours (Claude copper, Gemini multicolour, GPT monochrome). States come only from real stream events (sent, tool, text, done, error, stop); it never invents reasoning. Click opens the panel of those events. Fixed size (no layout shift), pauses off screen and in background tabs, still for reduced motion.', file: 'AIActivityBubble.vue', usage: `<AIActivityBubble :provider="p.provider" :state="p.activity" :label="modelName" :elapsed="'3.2 s'" @open="showActivity = true" />\n\n// states: idle listening transcribing understanding thinking searching\n//         tools artifact streaming completed failed cancelled` },
  { id: 'providerlogo', title: 'ProviderLogo', what: 'Small original marks for each AI provider (not the vendors\u2019 logos), with an accessible name. Unknown providers get a neutral ring.', file: 'ProviderLogo.vue', usage: `<ProviderLogo provider="anthropic" :size="20" />\n<ProviderLogo provider="google" label="Gemini 2.5 Pro" />` },
  { id: 'sandbox', title: 'SandboxFrame', what: 'Runs generated web content (artifacts) in public/sandbox.html inside sandbox="allow-scripts" without allow-same-origin: an opaque origin with no Astra cookies, storage, credentials or parent page, and a CSP with no network. The document arrives by postMessage. If the server does not serve /sandbox.html with its own headers yet, it says so instead of showing a blank frame.', file: 'SandboxFrame.vue', usage: `<SandboxFrame :doc="sandboxDoc(html, { full: true })" title="Counter app preview" />` },
  { id: 'scroll', title: 'ScrollArea', what: 'Scrolling body with soft edge fades and up / down arrows when there is more.', file: 'ScrollArea.vue', usage: `<ScrollArea content-class="flex flex-col gap-3 p-4">…long content…</ScrollArea>` },
  { id: 'dialogs', title: 'Dialogs', what: 'GlassDialog for full dialogs (a bottom sheet on phones), MiniDialog for small confirms. Register the name in stores/ui.ts and DialogHost; open with ui.open(name, props). Back / edge swipe closes the top one. On phones the sheet has a grip (SheetGrip + useSheetDrag in interaction/sheetDrag.ts): drag down to close, up to expand, tap to toggle; the header drags too. Custom sheets add the same two lines.', file: 'GlassDialog.vue', usage: `<GlassDialog name="sync" label="Connections" icon="cloud_sync" size="M">\n  …\n  <template #footer="{ close }"><button @click="close">Done</button></template>\n</GlassDialog>\n\n// open it\nui.open('sync')

// a hand-built sheet
const drag = useSheetDrag({ panel, enabled: () => ui.mobile, expandable: () => true, onClose })
<div ref="panel" role="dialog" class="relative …">
  <SheetGrip v-if="ui.mobile" :drag="drag" expandable />
  <header class="touch-none" v-on="drag.head">…</header>` },
  { id: 'feedback', title: 'Toast · menu', what: 'ui.toast(message, icon, undo?) for results (with Undo for anything destructive); ui.openMenu(event, items) for row and toolbar menus.', usage: `ui.toast('Task deleted', 'delete', () => restore())\nui.openMenu(e, [\n  { icon: 'open_in_full', label: 'Open details', run: open },\n  { sep: true },\n  { icon: 'delete', label: 'Delete', danger: true, run: remove },\n])` },
  { id: 'interaction', title: 'Touch, motion and the browser', what: 'Press feedback, springs and transitions are app-wide (interaction/). The browser never fills app fields (autofill.ts) and copies happen inside the tap (lib/clipboard.ts). See CLAUDE.md.', file: 'autofill.ts', usage: `// press feedback: automatic on buttons, role=tab/switch, .pressable\n// copy a value that is still loading, on iPhone too\ncopyText(fetchValue())\n// a field that may be autofilled (login only)\n<input autocomplete="current-password" />` },
]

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
        <h1 class="m-0 text-[1.3em] font-[650]">Components</h1>
        <span class="truncate text-[.8em] text-text3">Live in the {{ themeName }} theme · examples only, nothing here touches your workspace</span>
      </div>
      <button class="h-[34px] flex-none rounded-[17px] border-0 bg-fill px-3.5 text-[.84em] font-[550] text-text" @click="ui.open('theme')">Change theme</button>
    </header>

    <div class="flex min-h-0 flex-1 gap-4">
      <nav aria-label="Sections" class="glass hidden w-[200px] flex-none flex-col gap-0.5 self-start rounded-r1 p-2 md:flex">
        <a v-for="e in ENTRIES" :key="e.id" :href="'#' + e.id" class="rounded-lg px-3 py-2 text-[.86em] text-text2 no-underline hover:bg-hover hover:text-text">{{ e.title }}</a>
      </nav>

      <ScrollArea class="glass min-w-0 flex-1 rounded-r1" content-class="flex flex-col gap-4 p-4 md:p-6">
        <section v-for="e in ENTRIES" :id="e.id" :key="e.id" class="flex scroll-mt-4 flex-col gap-3 border-b border-sep pb-6 last:border-0">
          <div class="flex flex-col gap-1">
            <h2 class="m-0 text-[1.08em] font-[650]">{{ e.title }}</h2>
            <p class="m-0 max-w-[720px] text-[.88em] leading-relaxed text-text2">{{ e.what }}</p>
          </div>

          <!-- live preview -->
          <div class="preview rounded-r2 border border-sep p-4">
            <div v-if="e.id === 'tokens'" class="flex flex-col gap-4">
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
                <button v-for="pv in ['anthropic', 'google', 'openai']" :key="pv" class="kchip" :aria-pressed="kitBubble.provider === pv" @click="kitBubble.provider = pv"><ProviderLogo :provider="pv" :size="14" />{{ { anthropic: 'Claude', google: 'Gemini', openai: 'GPT' }[pv] }}</button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button v-for="st in BUBBLE_STATES" :key="st" class="kchip" :aria-pressed="kitBubble.state === st" @click="kitBubble.state = st">{{ st }}</button>
              </div>
            </div>
            <div v-else-if="e.id === 'providerlogo'" class="flex flex-wrap items-center gap-4">
              <span v-for="pv in ['anthropic', 'google', 'openai', 'other']" :key="pv" class="flex items-center gap-2 text-[.88em]"><ProviderLogo :provider="pv" :size="24" />{{ pv }}</span>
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
.kchip {
  display: inline-flex;
  height: 28px;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--sep);
  border-radius: 999px;
  padding: 0 10px;
  background: transparent;
  color: var(--text2);
  font-size: 0.8em;
}
.kchip[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--text);
}
</style>
