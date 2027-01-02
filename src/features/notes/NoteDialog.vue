<script setup lang="ts">
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
/**
 * Note editor. Markdown notes get source / split / preview modes with import,
 * export, PDF, checklist → tasks and version history; rich notes get a
 * contenteditable editor (innerHTML set on open, read on input). A version is
 * kept on close when the content changed.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useActions } from '@/features/actions'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { recurrenceLabel } from '@/features/reminders/recurrence'
import { fmtTime, relDate } from '@/lib/date'
import type { NoteCheck } from '@/types'
import { mdPlain } from './markdown'
import { consOf, fDT, useNotes, type MdMode } from './store'
import MarkdownPreview from './MarkdownPreview.vue'
import MarkdownImport from './MarkdownImport.vue'
import MarkdownVisual from './MarkdownVisual.vue'
import { editorToMd, mdToEditor, VISUAL_TOOLS } from './mdVisual'
import { formatLocal, inserted, sameWords } from './format'
import { formatWithGemini, gemini, labelBlocks } from './formatAi'
import { useSettings } from '@/stores/settings'

const props = defineProps<{ id?: string; taskId?: string }>()
const ui = useUi()
const ws = useWorkspace()
const act = useActions()
const notes = useNotes()
const { saving, mdMode } = storeToRefs(notes)

// Opened without a note: start a new one (attached to the task when given).
const nid = ref(props.id || '')
if (!nid.value) {
  nid.value = notes.newNote({ attachTo: props.taskId, open: false })
  ui.props.note = { ...(ui.props.note || {}), id: nid.value }
}
watch(
  () => props.id,
  (v) => v && (nid.value = v),
)
watch(nid, (id) => notes.beginEdit(id), { immediate: true })
ui.onClose('note', () => notes.snapNote())

const n = computed(() => ws.note(nid.value))
const isMd = computed(() => n.value?.kind === 'md')

function touch() {
  notes.markSaving()
  notes.logEdit(nid.value)
}
function setTitle(e: Event) {
  notes.updNote(nid.value, { title: (e.target as HTMLInputElement).value })
  touch()
}

// ---- rich editor -----------------------------------------------------------
const ed = ref<HTMLElement | null>(null)
function syncEditor() {
  const el = ed.value
  if (!el || !n.value || isMd.value) return
  if (el.innerHTML !== n.value.body) el.innerHTML = n.value.body
}
onMounted(syncEditor)
watch([nid, ed], syncEditor)
// restore from history: the stored body changes while the editor still shows the old one
watch(
  () => n.value?.body,
  () => syncEditor(),
)
function onInput() {
  if (!ed.value) return
  notes.updNote(nid.value, { body: ed.value.innerHTML })
  touch()
}
const fmt: [string, string, string, string?][] = [
  ['format_bold', 'bold', 'Bold'],
  ['format_italic', 'italic', 'Italic'],
  ['format_underlined', 'underline', 'Underline'],
  ['strikethrough_s', 'strikeThrough', 'Strikethrough'],
  ['title', 'formatBlock', 'Heading', 'h3'],
  ['format_list_bulleted', 'insertUnorderedList', 'Bulleted list'],
  ['format_list_numbered', 'insertOrderedList', 'Numbered list'],
]
function runFmt(e: MouseEvent, c: string, a?: string) {
  e.preventDefault()
  document.execCommand(c, false, a)
  onInput()
}

// ---- markdown ----------------------------------------------------------------
const mode = computed<MdMode>(() => (ui.mobile && mdMode.value === 'split' ? 'source' : mdMode.value))
const modes = computed(() =>
  (
    [
      ['visual', 'edit_note', 'Visual editor'],
      ['source', 'code', 'Markdown source'],
      ['split', 'vertical_split', 'Split view'],
      ['preview', 'visibility', 'Rendered preview'],
    ] as [MdMode, string, string][]
  ).filter((x) => !(ui.mobile && x[0] === 'split')),
)
function setMd(v: string) {
  notes.updNote(nid.value, { md: v })
  touch()
}
const mdActs = computed(() => {
  const x = n.value!
  return [
    { i: 'upload_file', l: 'Import .md file', run: () => notes.importMarkdown() },
    { i: 'download', l: 'Export .md', run: () => notes.exportMd(x) },
    { i: 'content_copy', l: 'Copy Markdown', run: () => notes.copyText(x.md || '', 'Markdown copied') },
    { i: 'picture_as_pdf', l: 'Export as PDF', run: () => notes.exportPdf(x) },
    { i: 'playlist_add_check', l: 'Turn checklist into tasks', run: () => notes.mdToTasks(x) },
    { i: 'history', l: 'Version history', run: () => ui.open('ver', { id: x.id }) },
  ]
})
const cons = computed(() => (n.value ? consOf(n.value) : null))
const stale = computed(
  () =>
    !!cons.value &&
    cons.value.src.some((id) => {
      const x = ws.note(id)
      return !!x && x.updated > cons.value!.at
    }),
)
function refresh() {
  const t = ws.tasks.find((t) => t.noteIds.includes(nid.value))
  if (t) notes.openMerge(t.id, nid.value)
  else ui.toast('No linked task to refresh from', 'info')
}
const visual = ref<InstanceType<typeof MarkdownVisual> | null>(null)

// ---- format --------------------------------------------------------------------
/**
 * Lays the note out (headings, lists, paragraphs) without changing a word: Gemini labels the
 * lines, format.ts builds the Markdown; without Gemini the same is done by rules on this device.
 */
const settings = useSettings()
const formatting = ref(false)
let stopFormat: AbortController | null = null
/** text pasted a moment ago, laid out on this device: Gemini can do it better, if asked */
const pasted = ref<{ text: string; from: number; to: number; md: string } | null>(null)
watch(nid, () => {
  stopFormat?.abort()
  pasted.value = null
})
onBeforeUnmount(() => stopFormat?.abort())

async function layout(src: string, tables = true): Promise<{ md: string; by: string } | null> {
  const ctrl = (stopFormat = new AbortController())
  formatting.value = true
  try {
    if (!settings.s.aiOn) return { md: formatLocal(src, { tables }), by: 'on this device' }
    return { md: (await formatWithGemini(src, { tables, signal: ctrl.signal })).md, by: 'with Gemini' }
  } catch (e) {
    if (ctrl.signal.aborted) return null
    return { md: formatLocal(src, { tables }), by: 'on this device · ' + (e as Error).message }
  } finally {
    if (stopFormat === ctrl) formatting.value = false
  }
}
const stored = (id: string) => {
  const x = ws.note(id)
  return x ? (x.kind === 'md' ? x.md || '' : x.body) : null
}
/** write the new layout, with Undo while nothing else has changed */
function putLayout(id: string, was: string, now: string, by: string) {
  const write = (v: string) => {
    const md = ws.note(id)?.kind === 'md'
    notes.updNote(id, md ? { md: v } : { body: v })
    if (id !== nid.value) return
    if (md) visual.value?.show(v)
    touch()
  }
  notes.keepVersion(id)
  write(now)
  ui.toast('Formatted ' + by, 'format_paint', () => (stored(id) === now ? write(was) : ui.toast('The note changed since · the earlier text is in Version history', 'info')))
}
async function formatNote() {
  if (formatting.value || !n.value) return
  visual.value?.save()
  pasted.value = null
  const id = nid.value
  const was = stored(id) ?? ''
  let src = was
  if (!isMd.value) {
    const box = document.createElement('div')
    box.innerHTML = was
    if (box.querySelector('img,table,video,iframe,u,[style*="underline"]')) return ui.toast('This note has images, tables or underlining that Format can’t keep, so nothing was changed', 'info')
    // line breaks are lines of their own here
    box.querySelectorAll('br').forEach((b) => b.closest('li,pre') || b.replaceWith('\u2028'))
    src = editorToMd(box).replace(/[ \t]*\u2028[ \t]*/g, '\n')
  }
  if (!src.trim()) return ui.toast('Nothing to format yet', 'info')
  const r = await layout(src, isMd.value)
  if (!r) return
  if (stored(id) !== was) return ui.toast('The note changed while it was being formatted, so nothing was replaced', 'info')
  const now = ws.note(id)?.kind === 'md' ? r.md : mdToEditor(r.md)
  if (now === was) return ui.toast('Already formatted ' + r.by, 'check_circle')
  putLayout(id, was, now, r.by)
}
async function onPasted(p: { text: string; before: string; after: string }) {
  const at = inserted(p.before, p.after)
  const md = p.after.slice(at.from, at.to)
  // pasted into the middle of a line: that line's own words are not part of the paste
  if (!settings.s.aiOn || !sameWords(p.text, md)) return void (pasted.value = null)
  const id = nid.value
  const g = await gemini().catch(() => null)
  if (!g || id !== nid.value) return
  pasted.value = { text: p.text, ...at, md }
  if (settings.s.notesAutoFormat) void formatPasted()
}
async function formatPasted(always = false) {
  const p = pasted.value
  if (!p || formatting.value) return
  if (always) settings.set('notesAutoFormat', true)
  const id = nid.value
  const r = await layout(p.text)
  pasted.value = null
  if (!r || id !== nid.value) return
  visual.value?.save()
  const was = stored(id) ?? ''
  // typing went on meanwhile: the pasted part must still be there, once, as it was
  const from = was.slice(p.from, p.to) === p.md ? p.from : was.indexOf(p.md)
  if (from < 0 || (from !== p.from && was.indexOf(p.md, from + 1) >= 0)) return ui.toast('You edited the pasted text, so its layout was left as it is', 'info')
  const now = was.slice(0, from) + r.md + was.slice(from + p.md.length)
  if (now !== was) putLayout(id, was, now, r.by)
  else ui.toast('Formatted ' + r.by, 'format_paint')
}
/** while typing: Gemini labels the finished lines, the editor reshapes them (autoFormat.ts) */
const auto = computed(() => (settings.s.aiOn && settings.s.notesAutoFormat && !formatting.value ? labelBlocks : null))
const onFormatted = (undo: () => void) => ui.toast('Formatted with Gemini', 'format_paint', undo)
function toggleAuto() {
  const on = !settings.s.notesAutoFormat
  settings.set('notesAutoFormat', on)
  ui.toast(on ? 'Auto-format on · finished lines and pasted text go to Gemini through Aureon' : 'Auto-format off · press Format when you want it', 'format_paint')
}
const words = computed(() => mdPlain(n.value?.md).split(' ').filter(Boolean).length + ' words')

// ---- checklist, files, tags, reminders, links ------------------------------
const setC = (c: NoteCheck[]) => notes.updNote(nid.value, { check: c })
function toggleCheck(i: number) {
  setC(n.value!.check.map((x, j) => (j === i ? { ...x, d: !x.d } : x)))
}
function setCheck(i: number, e: Event) {
  const t = (e.target as HTMLInputElement).value
  setC(n.value!.check.map((x, j) => (j === i ? { ...x, t } : x)))
}
function rmCheck(i: number) {
  setC(n.value!.check.filter((_x, j) => j !== i))
}
function addCheck(e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  if (e.key === 'Enter' && el.value.trim()) {
    setC([...n.value!.check, { t: el.value.trim(), d: false }])
    el.value = ''
  }
}
const pool = [
  { name: 'screenshot.png', size: '840 KB', i: 'image' },
  { name: 'spec.pdf', size: '1.4 MB', i: 'picture_as_pdf' },
  { name: 'recording.m4a', size: '3.1 MB', i: 'mic' },
]
function addFile() {
  const x = n.value!
  notes.updNote(x.id, { files: [...x.files, pool[x.files.length % 3]] })
  ui.toast('Sample file attached', 'attach_file')
}
function rmFile(i: number) {
  notes.updNote(nid.value, { files: n.value!.files.filter((_x, j) => j !== i) })
}
const addTag = (e: MouseEvent) => notes.tagMenu(e, n.value!.tags, (v) => notes.updNote(nid.value, { tags: v }))
const remind = () => act.newReminder({ title: n.value!.title, link: { k: 'note', id: nid.value } })
const rems = computed(() =>
  ws.reminders
    .filter((r) => r.link && r.link.k === 'note' && r.link.id === nid.value)
    .map((r) => ({
      key: r.id,
      title: r.title,
      when: r.rec.freq !== 'none' ? recurrenceLabel(r) : relDate(r.date) + ', ' + fmtTime(r.time),
      icon: r.rec.freq !== 'none' ? 'repeat' : 'notifications',
    })),
)
const linked = computed(() => ws.tasks.filter((t) => t.noteIds.includes(nid.value)))
function unlink(e: MouseEvent, tid: string) {
  e.stopPropagation()
  notes.unlink(tid, nid.value)
}
const close = () => ui.close('note')
</script>

<template>
  <GlassDialog name="note" label="Note editor" size="L" max-width="820px" tall :scroll="false">
    <template #header>
      <div class="flex flex-none items-center gap-1 border-b border-sep pb-2 pl-4 pr-3 pt-3">
        <span class="mr-auto flex items-center gap-[5px] text-[.78em] text-text3">
          <span class="ms text-[16px]">{{ saving ? 'progress_activity' : 'cloud_done' }}</span>{{ saving ? 'Saving…' : 'Saved' }}
        </span>
        <template v-if="n">
          <button
            :aria-label="n.pinned ? 'Unpin' : 'Pin'"
            :data-tip="n.pinned ? 'Unpin' : 'Pin'"
            class="hd-btn"
            :style="{ background: n.pinned ? 'var(--accent-soft)' : 'transparent', color: n.pinned ? 'var(--accent)' : 'var(--text2)' }"
            @click="notes.updNote(n.id, { pinned: !n.pinned })"
          >
            <span class="ms text-[19px]">push_pin</span>
          </button>
          <button aria-label="Add reminder" data-tip="Add reminder" class="hd-btn hov" @click="remind">
            <span class="ms text-[19px]">notification_add</span>
          </button>
          <button aria-label="Attach file" data-tip="Attach file" class="hd-btn hov" @click="addFile">
            <span class="ms text-[19px]">attach_file</span>
          </button>
          <button aria-label="Tags" data-tip="Tags" class="hd-btn hov" @click="addTag">
            <span class="ms text-[19px]">sell</span>
          </button>
          <button aria-label="Convert to task" data-tip="Convert to task" class="hd-btn hov" @click="notes.convertNote(n.id)">
            <span class="ms text-[19px]">add_task</span>
          </button>
          <button aria-label="Delete note" data-tip="Delete note" class="hd-btn hov del" @click="notes.deleteNote(n.id)">
            <span class="ms text-[19px]">delete</span>
          </button>
        </template>
        <button aria-label="Close" class="hd-btn ml-1" style="background: var(--fill); color: var(--text2)" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <template v-if="n">
      <div v-if="!isMd" class="flex flex-none gap-0.5 overflow-x-auto border-b border-sep px-3 py-1.5 [scrollbar-width:none]">
        <button
          v-for="f in fmt"
          :key="f[1]"
          :aria-label="f[2]"
          :data-tip="f[2]"
          class="grid h-[30px] w-8 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-text2 hover:bg-hover"
          @mousedown="runFmt($event, f[1], f[3])"
        >
          <span class="ms text-[19px]">{{ f[0] }}</span>
        </button>
        <span class="min-w-2 flex-1" />
        <button class="chip flex-none" :disabled="formatting" :aria-busy="formatting" data-tip="Lay out headings, lists and paragraphs with Gemini · your words stay the same" data-format-note @mousedown.prevent @click="formatNote">
          <span class="ms text-[17px]" :class="{ 'animate-spin': formatting }">{{ formatting ? 'progress_activity' : 'format_paint' }}</span>{{ formatting ? 'Formatting…' : 'Format' }}
        </button>
      </div>
      <div v-else class="flex flex-none items-center gap-0.5 overflow-x-auto border-b border-sep px-3 py-1.5 [scrollbar-width:none]">
        <div role="group" aria-label="Editor mode" class="has-liquid relative flex flex-none gap-0.5 rounded-[10px] bg-fill p-0.5">
          <LiquidIndicator variant="accent" />
          <button
            v-for="b in modes"
            :key="b[0]"
            :aria-label="b[2]"
            :data-tip="b[2]"
            :data-active="mode === b[0]"
            :aria-pressed="mode === b[0]"
            class="grid h-7 w-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent transition-[color] duration-200"
            :style="{ color: mode === b[0] ? 'var(--accent)' : 'var(--text2)' }"
            @click="mdMode = b[0]"
          >
            <span class="ms text-[18px]">{{ b[1] }}</span>
          </button>
        </div>
        <button class="chip ml-1.5 flex-none" :disabled="formatting" :aria-busy="formatting" data-tip="Lay out headings, lists and paragraphs with Gemini · your words stay the same" data-format-note @mousedown.prevent @click="formatNote">
          <span class="ms text-[17px]" :class="{ 'animate-spin': formatting }">{{ formatting ? 'progress_activity' : 'format_paint' }}</span>{{ formatting ? 'Formatting…' : 'Format' }}
        </button>
        <button
          v-if="mode === 'visual'"
          class="chip ml-1 flex-none"
          :aria-pressed="settings.s.notesAutoFormat"
          :style="settings.s.notesAutoFormat ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined"
          aria-label="Format automatically while I type"
          data-tip="Format automatically while I type and paste, with Gemini"
          data-format-auto
          @mousedown.prevent
          @click="toggleAuto"
        >
          Auto
        </button>
        <template v-if="mode === 'visual'">
          <span class="mx-1.5 h-5 w-px flex-none bg-sep" aria-hidden="true" />
          <button
            v-for="b in VISUAL_TOOLS"
            :key="b[0]"
            :aria-label="b[2]"
            :data-tip="b[2]"
            class="grid h-[30px] w-8 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-text2 hover:bg-hover"
            @mousedown.prevent
            @click="visual?.cmd(b[0])"
          >
            <span class="ms text-[19px]">{{ b[1] }}</span>
          </button>
        </template>
        <span class="min-w-2 flex-1" />
        <button
          v-for="b in mdActs"
          :key="b.i"
          :aria-label="b.l"
          :data-tip="b.l"
          class="grid h-[30px] w-8 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-text2 hover:bg-hover"
          @click="b.run"
        >
          <span class="ms text-[19px]">{{ b.i }}</span>
        </button>
      </div>

      <ScrollArea content-class="flex flex-col gap-3.5 px-6 pb-7 pt-[18px]">
        <input
          :value="n.title"
          aria-label="Note title"
          v-writing="{ id: `note:${nid}:title` }"
          placeholder="Title"
          class="w-full border-0 bg-transparent p-0 text-[1.6em] font-bold tracking-[-.02em]"
          @input="setTitle"
        />
        <div class="-mt-2 flex flex-wrap gap-x-3 gap-y-1.5 text-[.76em] text-text3">
          <span>Created {{ fDT(n.created) }}</span><span>Edited {{ fDT(n.updated) }}</span>
          <span v-for="g in n.tags" :key="g" class="inline-flex items-center gap-1 text-text2"
            ><span class="h-[7px] w-[7px] rounded-full" :style="{ background: ws.tagCol(g) }" />{{ g }}</span
          >
        </div>

        <div
          v-if="!isMd"
          ref="ed"
          contenteditable="true"
          role="textbox"
          aria-multiline="true"
          aria-label="Note body"
          v-writing="{ id: `note:${nid}:body` }"
          data-ph="Start writing…"
          class="rich min-h-[120px] text-[1.02em] leading-[1.6] outline-none"
          @input="onInput"
        />
        <template v-else>
          <div
            v-if="stale"
            role="status"
            class="flex items-center gap-2.5 rounded-r3 px-3 py-[9px] text-[.84em]"
            style="background: color-mix(in oklch, var(--warn) 16%, transparent)"
          >
            <span class="ms text-[18px] text-warn">sync_problem</span>
            <span class="flex-1">Source notes changed after this was consolidated.</span>
            <button class="h-7 cursor-pointer rounded-[14px] border-0 bg-glass-strong px-3 text-[.92em] font-semibold" @click="refresh">
              Review update
            </button>
          </div>
          <div v-if="cons" class="flex flex-wrap items-center gap-1.5 text-[.78em] text-text3">
            <span class="ms text-[15px]">merge_type</span>Consolidated from
            <button
              v-for="id in cons.src"
              :key="id"
              class="h-[22px] cursor-pointer rounded-[11px] border-0 bg-fill px-2 text-[.95em]"
              @click="notes.openNote(id)"
            >
              {{ ws.noteTitle(id) }}
            </button>
          </div>
          <div v-if="pasted && !formatting" role="status" class="flex flex-wrap items-center gap-2 rounded-r3 bg-fill px-3 py-2 text-[.84em]" data-pasted-bar>
            <span class="min-w-[180px] flex-1 text-text2">Pasted text was laid out on this device. Gemini can do it better: the text goes to Google through Aureon.</span>
            <button class="chip" data-pasted-format @mousedown.prevent @click="formatPasted()">Format with Gemini</button>
            <button class="chip" data-tip="Every time you paste plain text into a note · turn off in Settings" data-pasted-always @mousedown.prevent @click="formatPasted(true)">Always</button>
            <button class="icon-btn" aria-label="Dismiss" @click="pasted = null"><span class="ms text-[18px]">close</span></button>
          </div>
          <MarkdownVisual v-if="mode === 'visual'" ref="visual" :key="nid" :model-value="n.md || ''" :writing="`note:${nid}:visual`" @update:model-value="setMd" :auto="auto" @pasted="onPasted" @formatted="onFormatted" />
          <div v-else class="grid items-start gap-3.5" :style="{ gridTemplateColumns: mode === 'split' ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)' }">
            <textarea
              v-if="mode !== 'preview'"
              :value="n.md"
              aria-label="Markdown source"
              v-writing="{ id: `note:${nid}:md`, format: 'markdown' }"
              spellcheck="false"
              placeholder="# Paste or write Markdown"
              class="md-src min-h-[360px] w-full resize-none rounded-r3 border border-sep bg-fill px-3.5 py-3 font-mono text-[.84em] leading-[1.6]"
              @input="setMd(($event.target as HTMLTextAreaElement).value)"
            />
            <MarkdownPreview
              v-if="mode !== 'source'"
              :src="n.md || ''"
              editable
              aria-label="Rendered preview"
              class="min-w-0 px-0.5 pt-0.5 leading-[1.6] [overflow-wrap:anywhere]"
              @update:src="setMd"
            />
          </div>
          <span class="text-[.74em] text-text3">{{ words }} · {{ mode === 'visual' ? 'edit as you see it, saved as Markdown' : 'the Markdown source is saved as you type' }}</span>
        </template>

        <div class="flex flex-col gap-0.5">
          <div v-for="(c, i) in n.check" :key="i" class="flex items-center gap-2 py-[3px]">
            <button
              aria-label="Toggle item"
              class="grid cursor-pointer border-0 bg-transparent p-0"
              :style="{ color: c.d ? 'var(--accent)' : 'var(--text3)' }"
              @click="toggleCheck(i)"
            >
              <span class="ms text-[21px]">{{ c.d ? 'check_circle' : 'radio_button_unchecked' }}</span>
            </button>
            <input
              :value="c.t"
              aria-label="Checklist item"
              v-writing="{ id: `note:${nid}:check:${i}` }"
              class="flex-1 border-0 bg-transparent py-0.5"
              :style="{ textDecoration: c.d ? 'line-through' : 'none', color: c.d ? 'var(--text3)' : 'var(--text)' }"
              @input="setCheck(i, $event)"
            />
            <button aria-label="Remove item" class="grid cursor-pointer border-0 bg-transparent p-0 text-text3" @click="rmCheck(i)">
              <span class="ms text-[17px]">close</span>
            </button>
          </div>
          <div class="flex items-center gap-2 py-[3px]">
            <span class="ms text-[21px] text-text3">add_circle</span>
            <input aria-label="New checklist item" placeholder="Add checklist item" class="flex-1 border-0 bg-transparent py-0.5" @keydown="addCheck" />
          </div>
        </div>

        <div v-if="n.files.length" class="flex flex-wrap gap-2">
          <div v-for="(f, i) in n.files" :key="i" class="flex items-center gap-2 rounded-r3 bg-fill py-2 pl-2.5 pr-1.5 text-[.82em]">
            <span class="ms text-[18px] text-accent">{{ f.i }}</span>
            <span class="flex flex-col"><span class="font-[550]">{{ f.name }}</span><span class="text-[.9em] text-text3">{{ f.size }}</span></span>
            <button aria-label="Remove attachment" class="grid cursor-pointer border-0 bg-transparent text-text3" @click="rmFile(i)">
              <span class="ms text-[16px]">close</span>
            </button>
          </div>
        </div>

        <div v-if="rems.length" class="flex flex-col gap-1.5">
          <span class="text-[.84em] font-[650] text-text2">Reminders</span>
          <button
            v-for="r in rems"
            :key="r.key"
            class="flex cursor-pointer items-center gap-2 rounded-r3 border-0 bg-fill px-2.5 py-2 text-left text-[.86em]"
            @click="act.openReminder(r.key, null)"
          >
            <span class="ms text-[17px] text-accent">{{ r.icon }}</span><span class="flex-1">{{ r.title }}</span
            ><span class="text-text3">{{ r.when }}</span>
          </button>
        </div>

        <div class="flex flex-col gap-1.5 border-t border-sep pt-1.5">
          <span class="text-[.84em] font-[650] text-text2">Linked tasks</span>
          <div
            v-for="t in linked"
            :key="t.id"
            role="button"
            tabindex="0"
            class="flex cursor-pointer items-center gap-2.5 rounded-r3 bg-fill py-2 pl-2.5 pr-1.5 text-[.88em] hover:bg-hover"
            @click="act.openTask(t.id)"
          >
            <span class="ms text-[18px] text-accent">{{ t.done ? 'check_circle' : 'radio_button_unchecked' }}</span>
            <span class="min-w-0 flex-1 truncate" :style="{ textDecoration: t.done ? 'line-through' : 'none' }">{{ t.title }}</span>
            <span class="text-[.9em] text-text3">{{ relDate(t.scheduled) + (t.time ? ', ' + fmtTime(t.time) : '') }}</span>
            <button
              aria-label="Unlink from task"
              data-tip="Unlink (keeps the note)"
              class="grid h-[26px] w-[26px] cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3"
              @click="unlink($event, t.id)"
            >
              <span class="ms text-[16px]">link_off</span>
            </button>
          </div>
        </div>
      </ScrollArea>
    </template>
    <MarkdownImport />
  </GlassDialog>
</template>

<style scoped>
.hd-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.hov:hover {
  background: var(--hover);
}
.del:hover {
  color: var(--bad);
}
.rich :deep(:is(p, ul, ol, li, h1, h2, h3, h4, blockquote)) {
  /* browser defaults (Tailwind's preflight removes them) so rich notes look as in the prototype */
  margin: revert;
  padding: revert;
  list-style: revert;
  font-size: revert;
  font-weight: revert;
}
.md-src {
  field-sizing: content;
  tab-size: 2;
}
</style>
