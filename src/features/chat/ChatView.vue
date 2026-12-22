<script setup lang="ts">
/**
 * The Chat tab: history rail, the conversation (one panel, or two in Compare), the composer, and
 * the artifact workspace beside it (desktop, resizable) or over it (phones). Phones open history
 * as a drawer. Everything real comes from Aureon; what this server can't do yet says so.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useUi } from '@/stores/ui'
import { useNotes } from '@/features/notes/store'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import ChatHistory from './ChatHistory.vue'
import ChatPanel from './ChatPanel.vue'
import ChatComposer from './ChatComposer.vue'
import CompareTools from './CompareTools.vue'
import ArtifactWorkspace from './ArtifactWorkspace.vue'
import { useChat, type Panel, type UiMessage } from './store'
import { chatUi } from './ui'
import type { DetectedArtifact } from './render'

const ui = useUi()
const chat = useChat()
const notes = useNotes()
onMounted(() => void chat.init())
watch(
  () => ui.tab,
  (t) => t === 'chat' && void chat.init(),
)

const composer = ref<InstanceType<typeof ChatComposer> | null>(null)
/* the AI dialogs are app dialogs (GlassDialog via DialogHost): same chrome, sheet and back gesture */
const openContext = () => ui.open('aiContext')
const openVoice = () => ui.open('aiVoice', { onUse: voiceText, onExtract: (t: string) => review({ text: t, source: 'voice' }) })

/* ---------- message actions ---------- */
function saveNote(m: UiMessage) {
  const first = m.content.replace(/[#*`>_\-[\]]/g, '').trim().split('\n').find(Boolean) ?? 'AI answer'
  const id = notes.newNote({ title: first.slice(0, 80), md: m.content, open: false })
  ui.toast('Saved as a note', 'note_add', undefined)
  return id
}
const review = (r: { text: string; source: 'message' | 'conversation' | 'voice' | 'audio' | 'selection' | 'artifact'; preset?: UiMessage['suggestions'] }) => ui.open('aiExtract', r)
function extractFrom(m: UiMessage) {
  review({ text: m.content, source: 'message' })
}
function extractConversation(p: Panel) {
  const text = p.messages.map((m) => `${m.role === 'user' ? 'Me' : 'AI'}: ${m.content}`).join('\n\n')
  if (text.trim()) review({ text, source: 'conversation' })
}
function fromSuggestion(m: UiMessage, i: number) {
  const s = m.suggestions?.[i]
  if (s) review({ text: '', source: 'message', preset: [s] })
}

/* ---------- artifacts ---------- */
function openArtifact(p: Panel, m: UiMessage, a: DetectedArtifact) {
  chatUi.openArtifact({ detected: a, conversationId: p.conversationId, messageId: m.id, streaming: !a.complete, panelKey: p.key, messageKey: m.key })
}
/* live artifact: follow the streaming message the open artifact came from */
const liveSource = computed(() => {
  const o = chatUi.artifact
  if (!o?.panelKey) return null
  const p = chat.panels.find((x) => x.key === o.panelKey)
  return p?.messages.find((x) => x.key === o.messageKey) ?? null
})

/* ---------- layout: history drawer (phones), artifact pane width (desktop) ---------- */
const drawer = computed({ get: () => chatUi.history, set: (v) => (chatUi.history = v) })
const shown = ref(0) // phones: which Compare panel is visible
const panelTabs = computed(() =>
  chat.panels.map((p, i) => ({ k: i, l: `${i === 0 ? 'A' : 'B'} · ${chat.modelName(p.provider, p.model)}${p.busy ? ' …' : p.activity === 'failed' ? ' · failed' : ''}` })),
)
// a new round (or leaving Compare) closes the comparison so the answers stream in view
watch(
  () => [chat.busy, chat.mode, chat.panels[0]?.conversationId] as const,
  ([busy, mode], old) => {
    if (busy || mode !== 'compare' || (old && old[2] !== chat.panels[0]?.conversationId)) chatUi.comparing = false
  },
)
const paneW = ref(Number(localStorage.getItem('astra-chat-artifact-w')) || 520)
let drag: { x: number; w: number } | null = null
function startResize(e: PointerEvent) {
  drag = { x: e.clientX, w: paneW.value }
  ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
}
function moveResize(e: PointerEvent) {
  if (!drag) return
  paneW.value = Math.min(Math.max(360, drag.w - (e.clientX - drag.x)), Math.max(420, window.innerWidth - 560))
}
function endResize() {
  if (!drag) return
  drag = null
  try {
    localStorage.setItem('astra-chat-artifact-w', String(Math.round(paneW.value)))
  } catch {
    /* fine */
  }
}
function resizeKey(e: KeyboardEvent) {
  if (e.key === 'ArrowLeft') paneW.value = Math.min(paneW.value + 24, window.innerWidth - 560)
  if (e.key === 'ArrowRight') paneW.value = Math.max(360, paneW.value - 24)
}
function voiceText(t: string) {
  composer.value?.insert(t)
}
</script>

<template>
  <div class="cv" data-chat-workspace>
    <!-- history -->
    <aside v-if="!ui.mobile" class="rail" aria-label="Conversations">
      <ChatHistory />
    </aside>
    <Transition name="drawer">
      <div v-if="ui.mobile && drawer" class="dscrim" @click.self="drawer = false">
        <aside class="drawer glass-strong" aria-label="Conversations"><ChatHistory @opened="drawer = false" /></aside>
      </div>
    </Transition>

    <!-- conversation -->
    <section class="main" aria-label="Chat">
      <p v-if="!chat.available" class="banner">AI chat talks to Claude through Aureon. This prototype build has no AI, so nothing is simulated here.</p>
      <p v-else-if="chat.providersError" role="alert" class="banner bad">{{ chat.providersError }} <button class="chip ml-1.5" @click="chat.loadProviders()">Retry</button></p>
      <!-- phones: two stacked answers leave no room to read either, so Compare shows one at a time -->
      <div v-if="ui.mobile && chat.mode === 'compare'" class="ptabs">
        <SegmentedControl :model-value="chatUi.comparing ? -1 : shown" label="Compare panels" :options="panelTabs" @update:model-value="(i: number) => ((shown = i), (chatUi.comparing = false))" />
      </div>
      <div v-show="!(ui.mobile && chat.mode === 'compare' && chatUi.comparing)" class="panels" :class="{ two: chat.mode === 'compare', one: ui.mobile && chat.mode === 'compare' }">
        <ChatPanel
          v-for="(p, i) in chat.panels"
          v-show="!(ui.mobile && chat.mode === 'compare') || (shown === i && !chatUi.comparing)"
          :key="p.key"
          :p="p"
          :compare="chat.mode === 'compare'"
          :side="i === 0 ? 'a' : 'b'"
          @note="saveNote"
          @extract="extractFrom"
          @suggestion="fromSuggestion"
          @artifact="(m, a) => openArtifact(p, m, a)"
        />
      </div>
      <CompareTools v-if="chat.mode === 'compare'" @note="saveNote" @extract="extractFrom" />
      <div class="dock">
        <div v-if="chat.mode === 'single' && chat.panels[0].messages.length > 1 && !chat.busy" class="conv-acts">
          <button class="chip" @click="extractConversation(chat.panels[0])"><span class="ms text-[16px]">add_task</span>Tasks &amp; notes from this chat</button>
        </div>
        <ChatComposer ref="composer" voice @context="openContext" @voice="openVoice" />
      </div>
    </section>

    <!-- artifact workspace -->
    <template v-if="chatUi.artifact">
      <template v-if="!ui.mobile && !chatUi.fullscreen">
        <div class="resizer" role="separator" aria-orientation="vertical" aria-label="Resize the artifact panel" tabindex="0" @pointerdown="startResize" @pointermove="moveResize" @pointerup="endResize" @pointercancel="endResize" @keydown="resizeKey" />
        <aside class="apane" :style="{ width: paneW + 'px' }" aria-label="Artifact"><ArtifactWorkspace :live="liveSource" /></aside>
      </template>
      <ArtifactWorkspace v-else :live="liveSource" overlay />
    </template>
  </div>
</template>

<style scoped>
.cv {
  position: relative;
  display: flex;
  height: 100%;
  min-height: 0;
}
.rail {
  display: flex;
  width: 260px;
  flex: none;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--sep);
}
.main {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.panels {
  display: flex;
  min-height: 0;
  flex: 1;
}
.panels.two {
  gap: 10px;
  padding: 10px 10px 0;
}
.panels.one {
  padding-top: 6px;
}
.ptabs {
  display: flex;
  flex: none;
  padding: 8px 10px 0;
}
.ptabs > * {
  min-width: 0;
  flex: 1;
}
/* long model names truncate inside the shared segmented control */
.ptabs :deep([role='radio']) {
  min-width: 0;
}
.ptabs :deep([role='radio'] span) {
  overflow: hidden;
  text-overflow: ellipsis;
}
.dock {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px max(10px, env(safe-area-inset-bottom));
}
.conv-acts {
  display: flex;
  justify-content: center;
}
.banner {
  margin: 10px 12px 0;
  padding: 8px 12px;
  border-radius: var(--r3);
  background: var(--fill);
  font-size: 0.84em;
  color: var(--text2);
}
.banner.bad {
  color: var(--bad);
}
.resizer {
  width: 6px;
  flex: none;
  margin: 0 -3px;
  z-index: 2;
  cursor: col-resize;
  touch-action: none;
  background: linear-gradient(var(--sep), var(--sep)) center / 1px 100% no-repeat;
}
.resizer:hover,
.resizer:focus-visible {
  background: linear-gradient(var(--accent), var(--accent)) center / 2px 100% no-repeat;
}
.apane {
  display: flex;
  min-width: 360px;
  flex: none;
  flex-direction: column;
  min-height: 0;
}
.dscrim {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: color-mix(in oklch, var(--bg) 45%, transparent);
}
.drawer {
  display: flex;
  width: min(320px, 86%);
  height: 100%;
  flex-direction: column;
  box-shadow: var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.22s;
}
.drawer-enter-active .drawer,
.drawer-leave-active .drawer {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateX(-100%);
}
@media (prefers-reduced-motion: reduce) {
  .drawer-enter-active .drawer,
  .drawer-leave-active .drawer {
    transition: none;
  }
}
</style>
