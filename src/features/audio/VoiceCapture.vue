<script setup lang="ts">
/**
 * Voice and audio intelligence: record (pause, resume, stop, cancel) or upload audio, get the text
 * (live browser recognition in English, Telugu, Hindi or mixed; uploaded audio through Aureon's
 * transcription when it's set up), then improve it with Claude in one of six modes.
 *
 * The original transcript is always kept beside the improved one; you edit either, accept or
 * reject. Numbers, times, dates and project vocabulary that the improvement dropped are flagged,
 * never silently changed.
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import AIActivityBubble, { type BubbleState } from '@/components/ui/AIActivityBubble.vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { aiWorkspace, type CorrectMode } from '@/services/aiWorkspace'
import { useChat } from '@/features/chat/store'
import { createRecorder, fmtElapsed, recordingSupported, type SpeechLang } from './recorder'
import { addTerm, guardChanges, removeTerm, vocabulary } from './vocabulary'

/** opened with ui.open('aiVoice', { onUse, onExtract }) */
const props = defineProps<{ onUse?: (text: string) => void; onExtract?: (text: string) => void }>()
const ui = useUi()
const chat = useChat()
function use() {
  const t = finalText.value
  ui.close('aiVoice')
  props.onUse?.(t)
}
function extract() {
  const t = finalText.value
  ui.close('aiVoice')
  props.onExtract?.(t)
}

const lang = ref<SpeechLang>((localStorage.getItem('astra-voice-lang') as SpeechLang) || 'en')
const LANGS: { k: SpeechLang; l: string }[] = [
  { k: 'en', l: 'English' },
  { k: 'te', l: 'తెలుగు' },
  { k: 'hi', l: 'हिन्दी' },
  { k: 'mx', l: 'Mixed' },
]
function setLang(k: SpeechLang) {
  lang.value = k
  try {
    localStorage.setItem('astra-voice-lang', k)
  } catch {
    /* fine */
  }
}
const { r, start, pause, resume, stop, cancel, useFile } = createRecorder(() => lang.value)
onBeforeUnmount(() => cancel())

/* the transcript: what was heard (editable), and the improved version beside it */
const original = ref('')
const improved = ref('')
const improvedMode = ref<CorrectMode | null>(null)
const flags = ref<string[]>([])
const busy = ref<'' | 'transcribe' | 'correct'>('')
const err = ref('')
const heard = computed(() => (r.status === 'recording' || r.status === 'paused' ? (r.text + ' ' + r.interim).trim() : ''))

function finish() {
  stop()
  // live text arrives at the end of recognition: take it as the original
  setTimeout(() => {
    if (r.text && !original.value) original.value = r.text
  }, 350)
}
const canTranscribe = computed(() => !!r.blob && !!chat.providers?.transcription.configured)
async function transcribe() {
  if (!r.blob) return
  busy.value = 'transcribe'
  err.value = ''
  try {
    const t = await aiWorkspace.transcribe(r.blob, 'recording.' + (r.blob.type.includes('mp4') ? 'm4a' : r.blob.type.includes('ogg') ? 'ogg' : 'webm'), lang.value === 'mx' ? null : lang.value)
    original.value = t.text
  } catch (e) {
    err.value = (e as Error).message
  } finally {
    busy.value = ''
  }
}
function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!f) return
  if (!/^audio\/|^video\/(webm|mp4)/.test(f.type) && !/\.(m4a|mp3|wav|webm|ogg|aac|flac)$/i.test(f.name)) return void (err.value = 'That isn’t an audio file.')
  if (f.size > 25 * 1024 * 1024) return void (err.value = 'Audio files up to 25 MB.')
  useFile(f)
  original.value = ''
  if (canTranscribe.value) void transcribe()
}

const MODES: { k: CorrectMode; l: string; i: string }[] = [
  { k: 'correct', l: 'Correct words', i: 'spellcheck' },
  { k: 'refine', l: 'Refine idea', i: 'auto_fix_high' },
  { k: 'structure', l: 'Structure idea', i: 'format_list_bulleted' },
  { k: 'summarize', l: 'Summarize', i: 'short_text' },
  { k: 'professional', l: 'Professional', i: 'work' },
  { k: 'translate', l: 'Translate', i: 'translate' },
]
const target = ref('en')
const TARGETS = [
  { value: 'en', label: 'English' },
  { value: 'te', label: 'తెలుగు' },
  { value: 'hi', label: 'हिन्दी' },
]
const STATUS: Record<BubbleState, string> = { listening: 'Listening', transcribing: 'Transcribing', understanding: 'Improving', failed: 'Something went wrong' } as Record<BubbleState, string>
async function improve(m: CorrectMode) {
  const text = original.value.trim()
  if (!text || busy.value) return
  busy.value = 'correct'
  err.value = ''
  improvedMode.value = m
  try {
    const res = await aiWorkspace.correct({ text, mode: m, targetLanguage: m === 'translate' ? target.value : null, languageHint: lang.value === 'mx' ? 'mixed' : lang.value, vocabulary: vocabulary.value })
    improved.value = res.text
    flags.value = m === 'correct' || m === 'professional' || m === 'refine' ? guardChanges(text, res.text, vocabulary.value) : []
  } catch (e) {
    err.value = (e as Error).message
    improvedMode.value = null
  } finally {
    busy.value = ''
  }
}
function accept() {
  original.value = improved.value
  improved.value = ''
  improvedMode.value = null
  flags.value = []
}
function reject() {
  improved.value = ''
  improvedMode.value = null
  flags.value = []
}
const finalText = computed(() => (improved.value || original.value).trim())

const bubble = computed<BubbleState>(() =>
  r.status === 'recording' ? 'listening' : busy.value === 'transcribe' ? 'transcribing' : busy.value === 'correct' ? 'understanding' : err.value ? 'failed' : 'idle',
)
const newTerm = ref('')
const showVocab = ref(false)
const fileIn = ref<HTMLInputElement | null>(null)
</script>

<template>
  <GlassDialog name="aiVoice" label="Voice" icon="graphic_eq" :subtitle="STATUS[bubble] || 'Record or upload, then improve the text'" size="M">
    <SegmentedControl :model-value="lang" label="Language" small :options="LANGS" :class="{ 'pointer-events-none opacity-50': r.status === 'recording' }" @update:model-value="setLang" />

    <!-- recorder -->
    <div class="flex items-center gap-2.5">
      <template v-if="recordingSupported()">
        <button v-if="r.status !== 'recording' && r.status !== 'paused'" class="rec-btn" aria-label="Start recording" @click="start(), (original = ''), (improved = '')"><span class="ms">mic</span></button>
        <template v-else>
          <button class="rec-btn live" :aria-label="r.status === 'paused' ? 'Resume' : 'Pause'" :style="{ '--lvl': r.level }" @click="r.status === 'paused' ? resume() : pause()"><span class="ms">{{ r.status === 'paused' ? 'play_arrow' : 'pause' }}</span></button>
          <button class="icon-btn !bg-fill" aria-label="Stop" data-tip="Stop" @click="finish"><span class="ms text-[20px]">stop</span></button>
          <button class="icon-btn !bg-fill" aria-label="Cancel recording" data-tip="Discard" @click="cancel()"><span class="ms text-[20px]">delete</span></button>
        </template>
        <span class="font-mono text-[.9em]" aria-live="off">{{ fmtElapsed(r.elapsed) }}</span>
      </template>
      <span v-else class="text-[.84em] text-text3">This browser can’t record audio.</span>
      <span class="flex-1" />
      <AIActivityBubble provider="anthropic" :state="bubble" :size="34" label="Voice" />
      <button class="chip" @click="fileIn?.click()"><span class="ms text-[15px]">upload</span>Audio file</button>
      <input ref="fileIn" type="file" accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg" class="hidden" @change="onFile" />
    </div>
    <p v-if="r.status === 'recording' && !r.live" class="m-0 text-[.78em] text-text3">This browser has no live speech recognition; stop, then transcribe the recording.</p>
    <p v-if="heard" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.88em]" aria-live="polite">{{ heard }}</p>
    <audio v-if="r.url && r.status === 'stopped'" :src="r.url" controls class="w-full" />
    <div v-if="r.blob && r.status === 'stopped'" class="flex flex-wrap items-center gap-2 text-[.8em]">
      <button class="chip" :disabled="!canTranscribe || !!busy" @click="transcribe">{{ busy === 'transcribe' ? 'Transcribing…' : 'Transcribe on Aureon' }}</button>
      <span v-if="!chat.providers?.transcription.configured" class="text-text3">{{ chat.providers?.transcription.reason || 'Server transcription isn’t set up' }}</span>
    </div>
    <p v-if="err || r.error" role="alert" class="m-0 text-[.84em] text-bad">{{ err || r.error }}</p>

    <!-- transcript + improvement -->
    <div v-if="original || r.status === 'stopped'" class="grid gap-3" :class="{ 'md:grid-cols-2': !!improved }">
      <label class="flex flex-col gap-1.5">
        <span class="label">Original{{ improved ? '' : ' (edit freely)' }}</span>
        <textarea v-model="original" rows="5" class="field area" aria-label="Original transcript" v-writing="{ id: 'voice:original' }" />
      </label>
      <label v-if="improved" class="flex flex-col gap-1.5">
        <span class="label">{{ MODES.find((m) => m.k === improvedMode)?.l }}</span>
        <textarea v-model="improved" rows="5" class="field area" aria-label="Improved text" />
      </label>
    </div>
    <ul v-if="flags.length" class="m-0 flex list-none flex-col gap-1 rounded-r3 p-2.5 text-[.82em]" role="alert" style="background: color-mix(in oklch, var(--warn) 14%, transparent)">
      <li class="font-[650]">Check these: they were in your original but changed or went missing</li>
      <li v-for="f in flags" :key="f">· {{ f }}</li>
    </ul>
    <div v-if="improved" class="flex justify-end gap-2">
      <button class="btn btn-quiet" @click="reject">Keep original</button>
      <button class="btn btn-primary" @click="accept">Use this version</button>
    </div>
    <div v-else-if="original.trim()" class="flex flex-col gap-1.5">
      <span class="label">Improve with AI</span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button v-for="m in MODES" :key="m.k" class="chip" :disabled="!!busy" @click="improve(m.k)"><span class="ms text-[15px]">{{ m.i }}</span>{{ m.l }}</button>
        <MenuSelect v-model="target" variant="chip" label="Translate to" :options="TARGETS">
          <template #lead><span class="ms text-[15px] text-text3">arrow_forward</span></template>
        </MenuSelect>
      </div>
    </div>

    <!-- vocabulary -->
    <div class="flex flex-col gap-1.5">
      <button class="chip self-start" :aria-expanded="showVocab" @click="showVocab = !showVocab">
        <span class="ms text-[15px]">dictionary</span>Project vocabulary ({{ vocabulary.length }})<span class="ms text-[16px]">{{ showVocab ? 'expand_less' : 'expand_more' }}</span>
      </button>
      <div v-if="showVocab" class="flex flex-wrap items-center gap-1.5">
        <span v-for="v in vocabulary" :key="v" class="chip !pr-1">{{ v }}<button class="grid h-5 w-5 place-items-center rounded-full border-0 bg-transparent text-text3" :aria-label="`Remove ${v}`" @click="removeTerm(v)"><span class="ms text-[14px]">close</span></button></span>
        <form class="flex" @submit.prevent="addTerm(newTerm), (newTerm = '')">
          <input v-model="newTerm" aria-label="New term" placeholder="Add a term" autocomplete="off" class="field !h-7 !w-36 !px-2.5 text-[.82em]" />
        </form>
      </div>
    </div>

    <template #footer>
      <span />
      <div class="flex flex-wrap justify-end gap-2">
        <button class="btn btn-quiet" :disabled="!finalText" @click="extract"><span class="ms text-[17px]">add_task</span>Tasks &amp; notes</button>
        <button class="btn btn-primary" :disabled="!finalText" @click="use">Use in chat</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.rec-btn {
  --lvl: 0;
  display: grid;
  width: 56px;
  height: 56px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  cursor: pointer;
}
.rec-btn .ms {
  font-size: 28px;
}
.rec-btn.live {
  background: var(--bad);
  color: #fff;
  box-shadow: 0 0 0 calc(4px + var(--lvl) * 12px) color-mix(in oklch, var(--bad) 25%, transparent);
  transition: box-shadow 0.08s linear;
}
.area {
  height: auto;
  padding-top: 10px;
  padding-bottom: 10px;
  resize: vertical;
  line-height: 1.5;
}
@media (prefers-reduced-motion: reduce) {
  .rec-btn.live {
    transition: none;
  }
}
@media (pointer: coarse) {
  textarea,
  input {
    font-size: 16px;
  }
}
</style>
