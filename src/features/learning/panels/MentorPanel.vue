<script setup lang="ts">
/**
 * The Talking Mentor. Desktop: the context the mentor sees on the left (mode, concept, code,
 * console), the conversation on the right with the orb on top. Phone: conversation first, the
 * context behind a button. Voice: hold (or tap) the mic to ask; turn on Conversation for a
 * hands-free back and forth with an explicit mic state; Stop / Esc interrupts at any time.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { useLearning } from '../store'
import { useMentor, segments, type Marker, type MentorMode } from '../mentor'
import { fmtMs } from '../activity'

const ui = useUi()
const L = useLearning()
const M = useMentor()
const draft = ref('')
const showCtx = ref(false)
const list = ref<InstanceType<typeof ScrollArea> | null>(null)
const codeEl = ref<HTMLTextAreaElement | null>(null)
const CONCEPT = /^[a-z0-9][a-z0-9-]{0,31}(\.[a-z0-9][a-z0-9_-]{0,47}){1,4}$/
const conceptBad = computed(() => !!M.ctx.concept && !CONCEPT.test(M.ctx.concept))
const ctxCount = computed(() => [M.ctx.concept, M.ctx.code, M.ctx.console, M.ctx.lesson].filter(Boolean).length)
const LANGS = ['javascript', 'typescript', 'python', 'html', 'css', 'sql', 'rust', 'go', 'java', 'c', 'cpp', 'csharp', 'shell', 'other'].map((v) => ({ value: v, label: v }))
const WORD: Record<string, string> = {
  idle: 'Ready', listening: 'Listening…', understanding: 'Understanding your question…', processing: 'Thinking it through on Aureon…', explaining: 'Explaining…', speaking: 'Speaking…',
  waiting: 'Your turn', completed: 'Done', error: 'Something went wrong', searching: 'Searching…', executing: 'Running code…', evaluating: 'Checking results…', retrying: 'Retrying…',
}
const noVoice = computed(() => M.speakAnswers && !M.canSpeak)

onMounted(() => {
  void M.loadStatus()
  void M.loadVoiceList()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  M.interrupt()
})
// leaving the tab stops listening and speaking
watch(
  () => ui.tab,
  (t) => t !== 'learning' && M.interrupt(),
)
// the AI switch lives in Learning settings: re-check what the mentor may do when it changes
watch(
  () => L.prefs?.ai_enabled,
  () => void M.loadStatus(),
)
watch(
  () => L.section,
  (s) => s !== 'mentor' && M.interrupt(),
)
watch(
  () => M.turns.length && M.turns[M.turns.length - 1].text.length,
  () => nextTick(() => list.value?.$el?.querySelector?.('[data-end]')?.scrollIntoView({ block: 'end', behavior: 'smooth' })),
)
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && (M.busy || M.speaker.st.speaking || M.phase !== 'idle') && !ui.stack.length) {
    e.preventDefault()
    M.interrupt()
  }
}
function send() {
  if (!draft.value.trim()) return
  const t = draft.value
  draft.value = ''
  if (conceptBad.value) M.ctx.concept = ''
  void M.ask(t)
}
/* push-to-talk: hold to talk; a short tap toggles (start, then tap again to send) */
let downAt = 0
function micDown(e: PointerEvent) {
  if (M.continuous) return
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  downAt = Date.now()
  if (M.phase === 'recording') return void M.listenEnd()
  void M.listenStart()
}
function micUp() {
  if (M.continuous || M.phase !== 'recording') return
  if (Date.now() - downAt > 450) void M.listenEnd()
}
function micKey(e: KeyboardEvent) {
  if (e.key !== ' ' && e.key !== 'Enter') return
  e.preventDefault()
  if (M.phase === 'recording') void M.listenEnd()
  else void M.listenStart()
}
/** a course from what was asked here: the draft, else the last question (the person edits it first) */
function makeCourse() {
  const last = [...M.turns].reverse().find((t) => t.role === 'user')?.text ?? ''
  ui.open('learnCreateCourse', { text: draft.value.trim() || last || (M.ctx.concept ? `Teach me ${M.ctx.concept.split('.').join(' ')}` : '') })
}
function toggleConversation(on: boolean) {
  if (on) M.continuousStart()
  else M.continuousStop()
}
function selectLines() {
  const el = codeEl.value
  if (!el) return
  const a = M.ctx.code.slice(0, el.selectionStart).split('\n').length
  const b = M.ctx.code.slice(0, el.selectionEnd).split('\n').length
  M.ctx.selected_lines = el.selectionStart === el.selectionEnd ? '' : a === b ? String(a) : `${a}-${b}`
}
/** a [[line:N]] marker: select those lines in the code box */
function goMarker(m: Marker) {
  if (m.kind === 'part') return
  const [a, b] = m.ref.split('-').map(Number)
  const lines = M.ctx.code.split('\n')
  if (!a || a > lines.length) return
  showCtx.value = true
  const start = lines.slice(0, a - 1).join('\n').length + (a > 1 ? 1 : 0)
  const end = lines.slice(0, Math.min(b || a, lines.length)).join('\n').length
  nextTick(() => {
    codeEl.value?.focus()
    codeEl.value?.setSelectionRange(start, end)
  })
}
const markerLabel = (m: Marker) => (m.kind === 'part' ? `Part ${m.ref}` : `Line ${m.ref}`)
const setMode = (v: MentorMode) => {
  M.interrupt()
  M.mode = v
}
</script>

<template>
  <div class="mentor grid h-full min-h-0 gap-3 p-3 md:p-4 lg:grid-cols-[320px_minmax(0,1fr)]" data-mentor>
    <!-- context: what the mentor sees -->
    <section class="card ctx min-h-0" :class="{ open: showCtx }" aria-label="What the mentor sees">
      <div class="flex flex-col gap-2">
        <span class="label">Mode</span>
        <SegmentedControl :model-value="M.mode" label="Mentor mode" small :options="[{ k: 'mentor', l: 'Mentor' }, { k: 'practice', l: 'Practice' }, { k: 'exam', l: 'Exam' }]" @update:model-value="setMode" />
        <span class="text-[.76em] text-text3">{{ M.mode === 'mentor' ? 'Teaches step by step and asks you to predict.' : M.mode === 'practice' ? 'One hint at a time, never the full solution.' : 'No help during an assessment; feedback after you submit.' }}</span>
        <div v-if="M.mode === 'practice'" class="flex items-center gap-2">
          <span class="text-[.84em] text-text2">Hint</span>
          <SegmentedControl v-model="M.hintLevel" label="Hint level" small :options="[{ k: 1, l: 'Nudge' }, { k: 2, l: 'Idea' }, { k: 3, l: 'Step' }]" />
        </div>
      </div>
      <label class="flex flex-col gap-1.5">
        <span class="label">Concept</span>
        <input v-model.trim="M.ctx.concept" class="field" autocomplete="off" spellcheck="false" placeholder="e.g. javascript.arrays.map" :aria-invalid="conceptBad || undefined" aria-describedby="cpt" />
        <span id="cpt" class="text-[.74em]" :class="conceptBad ? 'text-bad' : 'text-text3'">{{ conceptBad ? 'Use language.topic.concept in lower case; it is left out until it matches.' : 'Your measured level and recent mistakes on it are included.' }}</span>
      </label>
      <div v-if="M.ctx.lesson || M.ctx.selected_part" class="note !items-start">
        <span class="ms text-[18px]">school</span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span>From the Playground{{ M.ctx.selected_part ? ` · selected: ${M.ctx.selected_part}` : '' }}</span>
          <span class="text-[.9em] text-text3">The mentor sees this lesson’s step and can point at its parts.</span>
        </span>
        <button class="icon-btn" aria-label="Remove the lesson context" @click="Object.assign(M.ctx, { lesson: '', selected_part: '', parts: [] })"><span class="ms text-[18px]">close</span></button>
      </div>
      <div class="flex flex-col gap-1.5" data-no-writing>
        <div class="flex items-center justify-between gap-2">
          <span class="label">Code</span>
          <MenuSelect v-model="M.ctx.language" variant="chip" label="Code language" :options="LANGS" />
        </div>
        <textarea ref="codeEl" v-model="M.ctx.code" class="field code !h-auto py-2" rows="7" spellcheck="false" autocomplete="off" aria-label="Code the mentor can see" placeholder="Paste code to ask about" @select="selectLines" @keyup="selectLines" @mouseup="selectLines" />
        <span class="text-[.74em] text-text3">{{ M.ctx.selected_lines ? `Lines ${M.ctx.selected_lines} selected` : 'Select lines to point the mentor at them.' }}</span>
      </div>
      <label class="flex flex-col gap-1.5" data-no-writing>
        <span class="label">Console output</span>
        <textarea v-model="M.ctx.console" class="field code !h-auto py-2" rows="3" spellcheck="false" autocomplete="off" placeholder="Errors or output (optional)" />
      </label>
    </section>

    <!-- conversation -->
    <section class="card conv min-h-0" aria-label="Mentor conversation">
      <header class="flex items-center gap-3">
        <ThinkingOrb :state="M.orb" :size="ui.mobile ? 52 : 72" :provider="M.status?.provider" label="Mentor" :paused="ui.tab !== 'learning'" @open="ui.open('learnActivity')" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.02em] font-[680] max-lg:hidden">Talking Mentor</span>
          <span class="truncate text-[.8em] text-text2" aria-live="polite">{{ M.phase === 'recording' && M.continuous ? 'Listening — pause to send' : WORD[M.orb] ?? M.orb }}</span>
        </div>
        <button class="chip lg:hidden" :aria-expanded="showCtx" @click="showCtx = !showCtx"><span class="ms text-[16px]">tune</span>Context{{ ctxCount ? ` · ${ctxCount}` : '' }}</button>
        <button class="icon-btn" aria-label="Create a course" data-tip="Create a course from this conversation" data-mentor-course @click="makeCourse"><span class="ms text-[19px]">auto_stories</span></button>
        <button v-if="M.turns.length" class="icon-btn" aria-label="Clear the conversation" data-tip="Clear" @click="M.clear()"><span class="ms text-[19px]">delete_sweep</span></button>
      </header>

      <p v-if="M.blocked" class="note" role="status">
        <span class="ms text-[18px]">info</span>
        <span class="flex-1">{{ M.blocked }}</span>
        <button v-if="M.status && !M.status.allowed && M.mode !== 'exam'" class="chip" @click="ui.open('learnSettings')">Settings</button>
      </p>

      <ScrollArea ref="list" class="min-h-0 flex-1" content-class="flex flex-col gap-2.5 py-1">
        <p v-if="!M.turns.length" class="m-0 px-2 py-8 text-center text-[.86em] text-text3 [text-wrap:pretty]">
          Ask about the concept you are learning, paste code that confuses you, or hold the mic and ask out loud.
          The mentor sees only what is on the left and your measured progress on that concept.
        </p>
        <article v-for="t in M.turns" :key="t.id" class="msg" :class="t.role">
          <div class="body">
            <template v-for="(g, i) in segments(t.text)" :key="i">
              <pre v-if="g.t === 'code'" class="blk" :aria-label="`Code${g.lang ? ' (' + g.lang + ')' : ''}`"><code>{{ g.text }}</code></pre>
              <button v-else-if="g.t === 'mark'" class="pill" :disabled="g.m.kind === 'part'" :aria-label="g.m.kind === 'part' ? `Part ${g.m.ref}` : `Show ${markerLabel(g.m).toLowerCase()} in the code`" @click="goMarker(g.m)">{{ markerLabel(g.m) }}</button>
              <span v-else class="whitespace-pre-wrap break-words">{{ g.text }}</span>
            </template>
            <span v-if="t.streaming && !t.text" class="text-text3">…</span>
          </div>
          <p v-if="t.error" class="m-0 text-[.8em] text-bad" role="alert">{{ t.error }}</p>
          <span v-if="t.role === 'user' && t.heard" class="meta">Spoken · {{ t.heard === 'whisper' ? 'transcribed by Aureon' : 'transcribed by the browser' }}</span>
          <span v-if="t.invocation" class="meta">{{ [t.invocation.model, t.invocation.input_tokens != null ? `${t.invocation.input_tokens} in / ${t.invocation.output_tokens} out tokens` : null, t.invocation.duration_ms != null ? fmtMs(t.invocation.duration_ms) : null].filter(Boolean).join(' · ') }}</span>
        </article>
        <span data-end />
      </ScrollArea>

      <div class="flex flex-col gap-2 border-0 border-t border-solid border-sep pt-2.5">
        <form class="flex items-end gap-2" @submit.prevent="send">
          <button
            type="button"
            class="mic"
            :class="{ on: M.phase === 'recording' }"
            :disabled="!M.canListen || !!M.blocked || M.continuous || M.phase === 'transcribing'"
            :aria-pressed="M.phase === 'recording'"
            :aria-label="M.phase === 'recording' ? 'Stop and send what you said' : 'Hold to talk (or tap to start)'"
            :data-tip="M.canListen ? 'Hold to talk · tap to start and stop' : 'No microphone in this browser'"
            @pointerdown="micDown"
            @pointerup="micUp"
            @keydown="micKey"
          >
            <span class="ms text-[22px]">{{ M.phase === 'recording' ? 'stop' : 'mic' }}</span>
            <i v-if="M.phase === 'recording'" class="lvl" :style="{ transform: `scale(${1 + M.rec.r.level * 0.6})` }" aria-hidden="true" />
          </button>
          <textarea v-model="draft" class="field min-w-0 flex-1 !h-auto resize-none py-2.5" rows="1" :disabled="!!M.blocked" :placeholder="M.blocked ? 'Unavailable' : 'Ask the mentor…'" aria-label="Your question" @keydown.enter.exact.prevent="send" />
          <button v-if="M.busy || M.speaker.st.speaking" type="button" class="btn btn-quiet" @click="M.interrupt()"><span class="ms text-[18px]">stop_circle</span>Stop</button>
          <button v-else class="btn btn-primary" type="submit" :disabled="!draft.trim() || !!M.blocked">Ask</button>
        </form>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[.8em]">
          <label class="flex items-center gap-2">
            <SwitchToggle :model-value="M.continuous" label="Conversation mode (hands-free)" @update:model-value="toggleConversation" />
            <span>Conversation</span>
          </label>
          <label class="flex items-center gap-2">
            <SwitchToggle v-model="M.speakAnswers" label="Speak the answers" />
            <span>Speak answers</span>
          </label>
          <span v-if="noVoice" class="text-text3">{{ M.lang === 'te' ? 'No Telugu voice on this device; answers are shown as text.' : 'This browser has no speech voices; answers are shown as text.' }}</span>
          <span v-if="M.speaker.st.error" class="text-bad">{{ M.speaker.st.error }}</span>
          <span v-if="M.continuous" class="flex items-center gap-1 text-accent"><span class="ms text-[16px]">mic</span>Mic on while “Listening”</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.ctx {
  overflow-y: auto;
}
@media (max-width: 1023px) {
  .ctx {
    display: none;
  }
  .ctx.open {
    display: flex;
    max-height: 46vh;
  }
  .mentor {
    grid-template-rows: auto minmax(0, 1fr);
  }
}
.code {
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.82em;
  line-height: 1.5;
  resize: vertical;
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--r3);
  background: var(--fill);
  font-size: 0.84em;
  color: var(--text2);
}
.msg {
  display: flex;
  max-width: min(640px, 92%);
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 16px;
}
.msg.user {
  align-self: flex-end;
  background: var(--accent-soft);
}
.msg.assistant {
  align-self: flex-start;
  background: color-mix(in srgb, var(--fill) 80%, transparent);
}
.body {
  font-size: 0.9em;
  line-height: 1.6;
}
.blk {
  margin: 6px 0;
  padding: 8px 10px;
  overflow-x: auto;
  border-radius: 10px;
  background: color-mix(in srgb, var(--text) 8%, transparent);
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.88em;
  line-height: 1.5;
  white-space: pre;
}
.pill {
  display: inline;
  margin: 0 1px;
  padding: 1px 7px;
  border: 0;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font: inherit;
  font-size: 0.9em;
  font-weight: 600;
  cursor: pointer;
}
.pill:disabled {
  cursor: default;
}
.meta {
  font-size: 0.72em;
  color: var(--text3);
}
.mic {
  position: relative;
  display: grid;
  width: 44px;
  height: 44px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: var(--fill);
  color: var(--text);
  cursor: pointer;
  touch-action: none;
}
.mic.on {
  background: var(--accent);
  color: var(--on-accent);
}
.mic:disabled {
  opacity: 0.45;
  cursor: default;
}
.lvl {
  position: absolute;
  inset: -4px;
  border: 2px solid var(--accent);
  border-radius: 999px;
  opacity: 0.5;
  pointer-events: none;
  transition: transform 80ms linear;
}
@media (prefers-reduced-motion: reduce) {
  .lvl {
    transition: none;
  }
}
</style>
