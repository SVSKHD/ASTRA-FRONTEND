<script setup lang="ts">
/**
 * One chat message. Assistant answers render Markdown (escaped), math and artifact cards; the
 * footer shows the real model, time, tokens and cost when Aureon sends them. Actions: copy, edit
 * (user, forks), regenerate and branch (assistant, fork), save as note, make tasks and notes.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { hasMath, loadMath, onMathReady, render } from './render'
import type { UiMessage } from './store'
import type { DetectedArtifact } from './render'
import ArtifactCard from './ArtifactCard.vue'

const props = defineProps<{ m: UiMessage; modelLabel: string; canFork: boolean; compact?: boolean }>()
const emit = defineEmits<{
  edit: [text: string]
  regenerate: []
  branch: []
  retry: []
  note: []
  extract: []
  suggestion: [index: number]
  artifact: [a: DetectedArtifact]
}>()
const ui = useUi()

// render at most once per frame while streaming (long answers stay smooth)
const shown = ref(render(props.m.content, props.m.status === 'streaming'))
let raf = 0
const rerender = () => {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    shown.value = render(props.m.content, props.m.status === 'streaming')
  })
}
watch(() => [props.m.content, props.m.status], rerender)
let off: (() => void) | null = null
onMounted(() => {
  off = onMathReady(rerender) as () => void
  if (hasMath(props.m.content)) void loadMath()
})
watch(
  () => props.m.status,
  (s) => s !== 'streaming' && hasMath(props.m.content) && void loadMath(),
)
onBeforeUnmount(() => {
  off?.()
  cancelAnimationFrame(raf)
})

/** html pieces with artifact cards in between */
const pieces = computed(() => {
  const out: ({ html: string } | { art: DetectedArtifact })[] = []
  const re = /<div data-artifact="(\d+)"><\/div>/g
  let last = 0
  let m: RegExpExecArray | null
  const h = shown.value.html
  while ((m = re.exec(h))) {
    if (m.index > last) out.push({ html: h.slice(last, m.index) })
    const a = shown.value.artifacts[+m[1]]
    if (a) out.push({ art: a })
    last = m.index + m[0].length
  }
  if (last < h.length) out.push({ html: h.slice(last) })
  return out
})
function onClick(e: MouseEvent) {
  const b = (e.target as HTMLElement).closest('[data-copy]') as HTMLElement | null
  if (!b) return
  const code = shown.value.codes[+b.dataset.copy!]
  if (code != null) {
    void copyText(code)
    ui.toast('Code copied', 'content_copy')
  }
}
function copy() {
  void copyText(props.m.content)
  ui.toast('Copied', 'content_copy')
}

const editing = ref(false)
const draft = ref('')
const editBox = ref<HTMLTextAreaElement | null>(null)
async function startEdit() {
  draft.value = props.m.content
  editing.value = true
  await nextTick()
  editBox.value?.focus()
}
function saveEdit() {
  const t = draft.value.trim()
  editing.value = false
  if (t && t !== props.m.content) emit('edit', t)
}

const usage = computed(() => {
  const u = props.m.usage
  if (!u) return ''
  const parts: string[] = []
  if (u.latencyMs != null) parts.push(u.latencyMs >= 1000 ? (u.latencyMs / 1000).toFixed(1) + ' s' : u.latencyMs + ' ms')
  if (u.inputTokens != null && u.outputTokens != null) parts.push(`${u.inputTokens.toLocaleString()} → ${u.outputTokens.toLocaleString()} tokens`)
  if (u.costUsd != null && +u.costUsd > 0) parts.push('$' + (+u.costUsd < 0.01 ? (+u.costUsd).toFixed(4) : (+u.costUsd).toFixed(3)))
  return parts.join(' · ')
})
const SUGGEST_ICON: Record<string, string> = { task: 'add_task', todo: 'check_box', note: 'note_add', reminder: 'notification_add', calendar_event: 'event' }
</script>

<template>
  <article class="cm" :class="[m.role, { compact }]" :aria-label="m.role === 'user' ? 'You' : modelLabel">
    <!-- user -->
    <template v-if="m.role === 'user'">
      <div v-if="m.context?.length || m.attachments?.length" class="flex flex-wrap justify-end gap-1">
        <span v-for="c in m.context" :key="'c' + c" class="chip"><span class="ms text-[13px]">link</span>{{ c }}</span>
        <span v-for="a in m.attachments" :key="a.id" class="chip"><span class="ms text-[13px]">{{ a.kind === 'image' ? 'image' : a.kind === 'pdf' ? 'picture_as_pdf' : 'table' }}</span>{{ a.name }}</span>
      </div>
      <div v-if="!editing" class="ubox">{{ m.content }}</div>
      <form v-else class="ubox editing" @submit.prevent="saveEdit">
        <textarea ref="editBox" v-model="draft" rows="3" aria-label="Edit your message" class="w-full resize-y border-0 bg-transparent text-inherit outline-none" @keydown.enter.exact.prevent="saveEdit" @keydown.esc="editing = false" />
        <div class="flex justify-end gap-2">
          <button type="button" class="act" @click="editing = false">Cancel</button>
          <button type="submit" class="act strong">Send in a new branch</button>
        </div>
      </form>
      <div v-if="!editing" class="tools right">
        <button class="ib" aria-label="Copy message" data-tip="Copy" @click="copy"><span class="ms">content_copy</span></button>
        <button v-if="canFork" class="ib" aria-label="Edit message" data-tip="Edit (new branch)" @click="startEdit"><span class="ms">edit</span></button>
      </div>
    </template>

    <!-- assistant -->
    <template v-else>
      <div class="abody" @click="onClick">
        <template v-for="(p, i) in pieces" :key="i">
          <div v-if="'html' in p" class="md" v-html="p.html" />
          <ArtifactCard v-else :a="p.art" @open="emit('artifact', p.art)" />
        </template>
        <span v-if="m.status === 'streaming' && !m.content" class="typing" aria-label="Waiting for the answer"><i /><i /><i /></span>
        <span v-else-if="m.status === 'streaming'" class="caret" aria-hidden="true" />
      </div>

      <div v-if="m.suggestions?.length" class="flex flex-col gap-1.5">
        <button v-for="(s, i) in m.suggestions" :key="i" class="sugg" @click="emit('suggestion', i)">
          <span class="ms text-[18px] text-accent">{{ SUGGEST_ICON[s.kind] || 'lightbulb' }}</span>
          <span class="min-w-0 flex-1 truncate text-left">
            <span class="text-text3">Suggested {{ s.kind.replace('_', ' ') }} · </span>{{ (s.fields.title as string) || (s.fields.text as string) || 'Untitled' }}
          </span>
          <span class="text-[.8em] font-[650] text-accent">Review</span>
        </button>
      </div>

      <div v-if="m.status === 'error'" role="alert" class="err">
        <span class="ms text-[17px]">error</span><span class="flex-1">{{ m.error }}</span>
        <button class="act strong" @click="emit('retry')">Retry</button>
      </div>
      <div v-else-if="m.status === 'cancelled'" class="note">
        <span class="ms text-[15px]">stop_circle</span>{{ m.detached ? 'Stopped on screen · this Aureon can’t cancel yet, so it may still finish and save the answer' : 'Stopped · the partial answer was saved' }}
      </div>

      <div v-if="m.status !== 'streaming'" class="tools">
        <span class="meta">{{ modelLabel }}<template v-if="usage"> · {{ usage }}</template></span>
        <span class="flex-1" />
        <template v-if="m.content">
          <button class="ib" aria-label="Copy answer" data-tip="Copy" @click="copy"><span class="ms">content_copy</span></button>
          <button v-if="canFork" class="ib" aria-label="Regenerate answer" data-tip="Regenerate (new branch)" @click="emit('regenerate')"><span class="ms">refresh</span></button>
          <button v-if="canFork && m.id != null" class="ib" aria-label="Branch from here" data-tip="Branch from here" @click="emit('branch')"><span class="ms">call_split</span></button>
          <button class="ib" aria-label="Save answer as a note" data-tip="Save as note" @click="emit('note')"><span class="ms">note_add</span></button>
          <button class="ib" aria-label="Make tasks and notes from this answer" data-tip="Make tasks & notes" @click="emit('extract')"><span class="ms">add_task</span></button>
        </template>
      </div>
    </template>
  </article>
</template>

<style scoped>
.cm {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 100%;
}
.cm.user {
  align-items: flex-end;
}
.ubox {
  max-width: min(82%, 640px);
  padding: 9px 14px;
  border-radius: 18px 18px 6px 18px;
  background: var(--accent-soft);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.ubox.editing {
  width: min(82%, 640px);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 220px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--fill);
  color: var(--text2);
  font-size: 0.74em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.abody {
  min-width: 0;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.md :deep(table) {
  display: block;
  max-width: 100%;
  overflow-x: auto;
}
.md :deep(.chat-math) {
  margin: 0.6em 0;
  overflow-x: auto;
  text-align: center;
}
.tools {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 30px;
  opacity: 0.85;
}
.tools.right {
  justify-content: flex-end;
  opacity: 0;
  transition: opacity 0.15s;
}
.cm.user:hover .tools.right,
.cm.user:focus-within .tools.right {
  opacity: 1;
}
@media (hover: none) {
  .tools.right {
    opacity: 0.85;
  }
}
.meta {
  min-width: 0;
  overflow: hidden;
  font-size: 0.74em;
  color: var(--text3);
  white-space: nowrap;
  text-overflow: ellipsis;
}
.ib {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
}
.ib .ms {
  font-size: 17px;
}
.ib:hover {
  background: var(--hover);
  color: var(--text);
}
.act {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 15px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.act.strong {
  background: var(--accent);
  color: var(--on-accent);
}
.sugg {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 6px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r3);
  background: var(--fill);
  color: inherit;
  font-size: 0.88em;
  cursor: pointer;
}
.err,
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.84em;
}
.err {
  padding: 8px 10px;
  border-radius: var(--r3);
  background: color-mix(in oklch, var(--bad) 11%, transparent);
  color: var(--text);
}
.err .ms {
  color: var(--bad);
}
.note {
  color: var(--text3);
}
.caret {
  display: inline-block;
  width: 7px;
  height: 1.05em;
  margin-left: 2px;
  vertical-align: text-bottom;
  border-radius: 2px;
  background: var(--accent);
  animation: blink 1s steps(2) infinite;
}
.typing {
  display: inline-flex;
  gap: 4px;
  padding: 8px 2px;
}
.typing i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text3);
  animation: dot 1.2s ease-in-out infinite;
}
.typing i:nth-child(2) {
  animation-delay: 0.15s;
}
.typing i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
@keyframes dot {
  0%,
  100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  40% {
    transform: translateY(-4px);
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .caret,
  .typing i {
    animation: none;
  }
}
</style>
