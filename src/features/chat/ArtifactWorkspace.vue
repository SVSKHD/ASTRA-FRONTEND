<script setup lang="ts">
/**
 * The artifact workspace: preview (sandboxed for web content) and source, edit, version history
 * with rollback, full screen, copy, download, save as note, link to a project or task, and "ask
 * for a change" through the chat. Desktop: beside the chat (resizable). Phones: a full-height
 * sheet that drags down to close.
 *
 * Versions live on Aureon (/api/ai/artifacts) when it has them; without that update everything
 * still works for this session and the panel says versions need the update.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useNotes } from '@/features/notes/store'
import SheetGrip from '@/components/ui/SheetGrip.vue'
import SandboxFrame from '@/components/ui/SandboxFrame.vue'
import { useSheetDrag } from '@/interaction/sheetDrag'
import { NEEDS_UPDATE, aiWorkspace, type ArtifactKind, type ArtifactVersionInfo } from '@/services/aiWorkspace'
import { extFor, loadMermaid, rendererFor, type Preview } from '@/features/artifacts/registry'
import { chatUi } from './ui'
import { useChat, type UiMessage } from './store'
import { detect } from './render'

const props = defineProps<{ live: UiMessage | null; overlay?: boolean }>()
const ui = useUi()
const ws = useWorkspace()
const notes = useNotes()
const chat = useChat()

const open = computed(() => chatUi.artifact!)
/* ---------- the content: live while streaming, then the saved / edited versions ---------- */
const kind = ref<ArtifactKind>(open.value.detected?.kind ?? 'code')
const title = ref(open.value.detected?.title ?? 'Artifact')
const language = ref(open.value.detected?.language ?? null)
const content = ref(open.value.detected?.content ?? '')
const savedId = ref<string | null>(open.value.savedId ?? null)
const versions = ref<ArtifactVersionInfo[]>([])
const current = ref(1)
const viewing = ref<number | null>(null)
const status = ref('')
const streaming = computed(() => !!props.live && props.live.status === 'streaming')

// follow the streaming message: the same artifact block (by position), growing
watch(
  () => props.live?.content,
  (c) => {
    if (c == null || !open.value.detected) return
    const a = detect(c, props.live?.status === 'streaming').artifacts[open.value.detected.index]
    if (a && !dirty.value) {
      content.value = a.content
      if (a.complete && open.value.streaming) {
        open.value.streaming = false
        void persist()
      }
    }
  },
)

async function persist() {
  if (savedId.value || streaming.value || chat.missing.has('artifacts') || !chat.providers?.discovered) return
  if (!open.value.detected?.complete && open.value.streaming) return
  try {
    // one stored artifact per message block: reuse it when it already exists
    const existing = open.value.conversationId ? await aiWorkspace.artifacts({ conversationId: open.value.conversationId }) : []
    const hit = existing.find((x) => x.messageId === open.value.messageId && x.title === title.value && x.kind === kind.value)
    const a = hit ?? (await aiWorkspace.createArtifact({ kind: kind.value, title: title.value, language: language.value, content: content.value, conversationId: open.value.conversationId, messageId: open.value.messageId }))
    savedId.value = a.id
    open.value.savedId = a.id
    await loadVersions()
  } catch (e) {
    status.value = (e as Error).message === NEEDS_UPDATE ? 'Versions need the Aureon AI-workspace update' : (e as Error).message
  }
}
async function loadVersions() {
  if (!savedId.value) return
  const d = await aiWorkspace.artifact(savedId.value)
  versions.value = d.versions
  current.value = d.version
  if (!dirty.value && viewing.value == null) content.value = d.content
}
onMounted(() => {
  if (savedId.value) void loadVersions().catch((e) => (status.value = (e as Error).message))
  else if (!streaming.value && open.value.detected?.complete !== false) void persist()
})

/* ---------- editing and versions ---------- */
const tab = ref<'preview' | 'source'>(rendererFor(kind.value).preview.length && ['code', 'vue', 'react', 'chart'].includes(kind.value) ? 'source' : 'preview')
const draft = ref<string | null>(null)
const dirty = computed(() => draft.value != null && draft.value !== content.value)
function edit() {
  draft.value = content.value
  tab.value = 'source'
}
async function saveVersion() {
  if (!dirty.value) return
  const next = draft.value!
  if (!savedId.value) {
    content.value = next
    draft.value = null
    return void ui.toast(chat.missing.has('artifacts') || !chat.providers?.discovered ? 'Changed here · saving versions needs the Aureon update' : 'Changed', 'edit')
  }
  try {
    await aiWorkspace.addVersion(savedId.value, next, 'user')
    content.value = next
    draft.value = null
    await loadVersions()
    ui.toast(`Saved version ${current.value}`, 'history')
  } catch (e) {
    ui.toast((e as Error).message, 'error')
  }
}
async function view(v: number) {
  if (!savedId.value) return
  if (v === current.value) {
    viewing.value = null
    return void loadVersions()
  }
  try {
    content.value = await aiWorkspace.artifactVersion(savedId.value, v)
    viewing.value = v
  } catch (e) {
    ui.toast((e as Error).message, 'error')
  }
}
async function restore(v: number) {
  if (!savedId.value) return
  try {
    await aiWorkspace.restoreVersion(savedId.value, v)
    viewing.value = null
    await loadVersions()
    ui.toast(`Restored version ${v} as version ${current.value}`, 'restore')
  } catch (e) {
    ui.toast((e as Error).message, 'error')
  }
}
/* rename in place: Enter or leaving the field saves, Escape cancels */
const naming = ref<string | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
function startRename() {
  naming.value = title.value
  void nextTick(() => nameInput.value?.select())
}
async function rename() {
  const t = naming.value?.trim()
  naming.value = null
  if (!t || t === title.value) return
  const before = title.value
  title.value = t
  if (savedId.value)
    await aiWorkspace.renameArtifact(savedId.value, t).catch((e) => {
      title.value = before
      ui.toast((e as Error).message, 'error')
    })
}

/* ---------- ask for a change (through the chat, so the conversation keeps the history) ---------- */
const ask = ref('')
const awaitingUpdate = ref<{ from: number } | null>(null)
async function requestChange() {
  const msg = ask.value.trim()
  if (!msg || chat.busy) return
  ask.value = ''
  const p = chat.panels.find((x) => x.key === open.value.panelKey) ?? chat.panels[0]
  awaitingUpdate.value = { from: p.messages.length }
  const sent = await chat.send(`Update this artifact (${rendererFor(kind.value).label}, "${title.value}"): ${msg}\n\nReturn the complete updated version in one fenced block.\n\n\`\`\`${language.value || kind.value}\n${draft.value ?? content.value}\n\`\`\``)
  if (!sent) {
    awaitingUpdate.value = null
    if (!ask.value) ask.value = msg
  }
}
const update = computed(() => {
  if (!awaitingUpdate.value) return null
  const p = chat.panels.find((x) => x.key === open.value.panelKey) ?? chat.panels[0]
  const m = p.messages.slice(awaitingUpdate.value.from).find((x) => x.role === 'assistant' && x.status === 'complete')
  return m ? (detect(m.content, false).artifacts.find((a) => a.kind === kind.value) ?? detect(m.content, false).artifacts[0] ?? null) : null
})
async function applyUpdate() {
  const u = update.value
  if (!u) return
  draft.value = u.content
  awaitingUpdate.value = null
  await saveVersion()
  tab.value = 'preview'
}

/* ---------- preview ---------- */
const preview = ref<Preview>({ mode: 'none', reason: '' })
const mermaidSrc = ref<string | null>(null)
async function refresh() {
  const r = rendererFor(kind.value)
  if (r.needsMermaid && !mermaidSrc.value) {
    preview.value = { mode: 'none', reason: 'Loading the diagram renderer…' }
    mermaidSrc.value = await loadMermaid().catch(() => null)
    if (!mermaidSrc.value) return void (preview.value = { mode: 'none', reason: 'The diagram renderer couldn’t load.' })
  }
  preview.value = await r.preview(draft.value ?? content.value, { mermaid: mermaidSrc.value })
}
let deb: ReturnType<typeof setTimeout> | undefined
watch([content, draft, kind], () => {
  clearTimeout(deb)
  // while it streams, rebuild the preview a few times a second, not on every token
  deb = setTimeout(() => void refresh(), streaming.value ? 400 : 120)
}, { immediate: true })

/* ---------- actions ---------- */
function copy() {
  void copyText(draft.value ?? content.value)
  ui.toast('Copied', 'content_copy')
}
function download() {
  const r = rendererFor(kind.value)
  const blob = new Blob([draft.value ?? content.value], { type: r.mime + ';charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = (title.value.replace(/[^\w.-]+/g, '-').replace(/^-|-$/g, '') || 'artifact') + '.' + extFor(kind.value, language.value)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
/** the artifact as note Markdown: documents as they are, everything else in a fenced block */
function noteMd() {
  const body = draft.value ?? content.value
  return ['markdown', 'document'].includes(kind.value) ? body : '```' + (language.value || kind.value) + '\n' + body + '\n```'
}
function saveNote() {
  notes.newNote({ title: title.value, md: noteMd(), open: false })
  ui.toast('Saved as a note', 'note_add')
}
/** link = save the artifact as a note and attach that note to the chosen project or task */
function linkMenu(e: MouseEvent) {
  const link = (attach: (noteId: string) => void, label: string) => () => {
    attach(notes.newNote({ title: title.value, md: noteMd(), open: false }))
    ui.toast(label, 'link')
  }
  const projects = ws.projects.slice(0, 12).map((p) => ({
    icon: 'folder_special',
    label: p.title,
    run: link((nid) => ws.updProject(p.id, (x) => ({ noteIds: [...x.noteIds, nid] })), `Saved to ${p.title}`),
  }))
  const tasks = ws.tasks
    .filter((t) => !t.done)
    .slice(-10)
    .map((t) => ({ icon: 'task_alt', label: t.title, run: link((nid) => ws.updTask(t.id, { noteIds: [...t.noteIds, nid] }), `Attached to ${t.title}`) }))
  const sep = projects.length && tasks.length ? [{ sep: true } as const] : []
  const items = [...projects, ...sep, ...tasks]
  ui.openMenu(e, items.length ? items : [{ icon: 'info', label: 'No projects or open tasks yet', disabled: true, run: () => {} }])
}

/* ---------- phone sheet ---------- */
const panel = ref<HTMLElement | null>(null)
const drag = useSheetDrag({ panel, enabled: () => !!props.overlay && ui.mobile, expandable: () => false, onClose: () => chatUi.closeArtifact() })
let unbind: (() => void) | undefined
onMounted(() => panel.value && props.overlay && ui.mobile && (unbind = drag.bindContent(panel.value)))
onBeforeUnmount(() => {
  unbind?.()
  clearTimeout(deb)
})
const r = computed(() => rendererFor(kind.value))
</script>

<template>
  <div :class="overlay ? 'ov' : 'docked'" @keydown.esc="chatUi.fullscreen ? (chatUi.fullscreen = false) : chatUi.closeArtifact()">
    <section ref="panel" class="aw" :class="{ sheet: overlay && ui.mobile, full: overlay && !ui.mobile }" role="region" :aria-label="`${r.label}: ${title}`">
      <SheetGrip v-if="overlay && ui.mobile" :drag="drag" />
      <header class="awh" v-on="overlay && ui.mobile ? drag.head : {}">
        <span class="ic"><span class="ms text-[19px]">{{ r.icon }}</span></span>
        <div class="flex min-w-0 flex-1 flex-col">
          <input
            v-if="naming !== null"
            ref="nameInput"
            v-model="naming"
            class="ttl nm"
            aria-label="Artifact name"
            maxlength="200"
            @keydown.enter.prevent="rename"
            @keydown.esc.stop.prevent="naming = null"
            @blur="rename"
          />
          <button v-else class="ttl" :aria-label="`Rename ${title}`" @click="startRename">{{ title }}</button>
          <span class="truncate text-[.74em] text-text3" aria-live="polite">
            {{ r.label }}<template v-if="streaming"> · being written…</template><template v-else-if="savedId"> · version {{ viewing ?? current }}{{ viewing != null && viewing !== current ? ` of ${current}` : '' }}</template><template v-if="status"> · {{ status }}</template>
          </span>
        </div>
        <button v-if="!ui.mobile" class="ib" :aria-label="chatUi.fullscreen ? 'Exit full screen' : 'Full screen'" :data-tip="chatUi.fullscreen ? 'Exit full screen' : 'Full screen'" @click="chatUi.fullscreen = !chatUi.fullscreen"><span class="ms">{{ chatUi.fullscreen ? 'close_fullscreen' : 'open_in_full' }}</span></button>
        <button class="ib" aria-label="Close artifact" @click="chatUi.closeArtifact()"><span class="ms">close</span></button>
      </header>

      <div class="bar">
        <div class="seg" role="tablist" aria-label="View">
          <button role="tab" :aria-selected="tab === 'preview'" :class="{ on: tab === 'preview' }" @click="tab = 'preview'">Preview</button>
          <button role="tab" :aria-selected="tab === 'source'" :class="{ on: tab === 'source' }" @click="tab = 'source'">Source</button>
        </div>
        <span class="flex-1" />
        <button class="ib" aria-label="Copy" data-tip="Copy" @click="copy"><span class="ms">content_copy</span></button>
        <button class="ib" aria-label="Download" data-tip="Download" @click="download"><span class="ms">download</span></button>
        <button class="ib" aria-label="Save as note" data-tip="Save as note" @click="saveNote"><span class="ms">note_add</span></button>
        <button class="ib" aria-label="Link to a project or task" data-tip="Link to a project or task" @click="linkMenu"><span class="ms">link</span></button>
      </div>

      <div v-if="tab === 'preview'" class="pv">
        <SandboxFrame v-if="preview.mode === 'sandbox'" :doc="preview.doc" :title="`Preview of ${title} (sandboxed)`" />
        <div v-else-if="preview.mode === 'html'" class="md safe" v-html="preview.html" />
        <p v-else class="m-0 p-6 text-center text-[.86em] text-text3">{{ preview.reason }}</p>
      </div>
      <div v-else class="src">
        <textarea
          :value="draft ?? content"
          :readonly="draft == null || streaming"
          spellcheck="false"
          data-no-writing
          data-sheet-nodrag
          class="code"
          :aria-label="`Source of ${title}`"
          @input="draft = ($event.target as HTMLTextAreaElement).value"
        />
      </div>

      <div v-if="update" class="upd" role="status">
        <span class="ms text-[18px] text-accent">auto_awesome</span>
        <span class="flex-1">The AI wrote an updated version.</span>
        <button class="pill" @click="awaitingUpdate = null">Dismiss</button>
        <button class="pill strong" @click="applyUpdate">Save as new version</button>
      </div>

      <footer class="awf">
        <template v-if="!streaming">
          <template v-if="draft == null">
            <button class="pill" @click="edit"><span class="ms text-[16px]">edit</span>Edit</button>
          </template>
          <template v-else>
            <button class="pill" @click="draft = null">Discard</button>
            <button class="pill strong" :disabled="!dirty" @click="saveVersion">Save version</button>
          </template>
          <details v-if="versions.length > 1" class="vers">
            <summary class="pill"><span class="ms text-[16px]">history</span>Versions ({{ versions.length }})</summary>
            <ol class="vlist">
              <li v-for="v in [...versions].reverse()" :key="v.version">
                <button class="vrow" :class="{ on: (viewing ?? current) === v.version }" @click="view(v.version)">v{{ v.version }} · {{ v.source === 'user' ? 'you' : 'AI' }}<template v-if="v.note"> · {{ v.note }}</template></button>
                <button v-if="v.version !== current" class="pill" @click="restore(v.version)">Restore</button>
              </li>
            </ol>
          </details>
        </template>
        <form class="ask" @submit.prevent="requestChange">
          <input v-model="ask" :disabled="chat.busy || streaming" aria-label="Ask for a change" placeholder="Ask for a change…" autocomplete="off" data-form-type="other" />
          <button class="ib" type="submit" :disabled="!ask.trim() || chat.busy" aria-label="Send change request"><span class="ms">arrow_upward</span></button>
        </form>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.docked {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.ov {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: color-mix(in oklch, var(--bg) 45%, transparent);
}
.aw {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.aw.full {
  width: 100%;
  height: 100%;
}
.aw.sheet {
  width: 100%;
  height: calc(100% - max(24px, env(safe-area-inset-top)));
  flex: none;
  border-radius: 22px 22px 0 0;
  box-shadow: var(--edge), var(--shadow);
  padding-bottom: env(safe-area-inset-bottom);
  animation: up 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}
.awh {
  display: flex;
  min-height: 54px;
  align-items: center;
  gap: 10px;
  padding: 6px 10px 6px 12px;
  border-bottom: 1px solid var(--sep);
}
.ic {
  display: grid;
  width: 34px;
  height: 34px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--accent);
}
.ttl.nm {
  width: 100%;
  border-radius: 8px;
  padding: 2px 6px;
  background: var(--fill);
  outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent);
}
.ttl {
  max-width: 100%;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  font: inherit;
  font-weight: 650;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: text;
}
.bar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 10px;
}
.seg {
  display: inline-flex;
  padding: 3px;
  border-radius: 12px;
  background: var(--fill);
}
.seg button {
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text2);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.seg button.on {
  background: var(--glass-strong);
  color: var(--text);
  box-shadow: 0 1px 4px -1px rgb(0 0 0 / 0.2);
}
.ib {
  display: grid;
  width: 34px;
  height: 34px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.ib:hover:not(:disabled) {
  background: var(--hover);
}
.ib .ms {
  font-size: 19px;
}
.pv,
.src {
  position: relative;
  display: flex;
  min-height: 0;
  flex: 1;
  margin: 0 10px;
  overflow: auto;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.frame {
  width: 100%;
  min-height: 100%;
  flex: 1;
  border: 0;
  border-radius: inherit;
  background: #fff;
}
.safe {
  padding: 14px;
}
.code {
  width: 100%;
  min-height: 100%;
  flex: 1;
  resize: none;
  padding: 12px 14px;
  border: 0;
  background: var(--fill);
  color: var(--text);
  font: 12.5px/1.55 'Geist Mono', ui-monospace, monospace;
  tab-size: 2;
  white-space: pre;
  outline: none;
}
.upd {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 10px 0;
  padding: 8px 10px;
  border-radius: var(--r3);
  background: var(--accent-soft);
  font-size: 0.84em;
}
.awf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 10px;
}
.pill {
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 5px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}
.pill.strong {
  background: var(--accent);
  color: var(--on-accent);
}
.pill:disabled {
  opacity: 0.45;
}
.vers {
  position: relative;
}
.vers summary::-webkit-details-marker {
  display: none;
}
.vlist {
  position: absolute;
  bottom: 38px;
  left: 0;
  z-index: 5;
  display: flex;
  min-width: 240px;
  max-height: 260px;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  border-radius: var(--r3);
  box-shadow: var(--edge), var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
  list-style: none;
}
.vlist li {
  display: flex;
  align-items: center;
  gap: 4px;
}
.vrow {
  flex: 1;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: 0.82em;
  text-align: left;
  cursor: pointer;
}
.vrow.on {
  background: var(--accent-soft);
}
.ask {
  display: flex;
  min-width: 200px;
  flex: 1;
  align-items: center;
  gap: 4px;
  padding-left: 12px;
  border-radius: 18px;
  background: var(--fill);
}
.ask input {
  min-width: 0;
  height: 36px;
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.88em;
  outline: none;
}
@keyframes up {
  from {
    transform: translateY(40%);
    opacity: 0.4;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aw.sheet {
    animation: none;
  }
}
</style>
