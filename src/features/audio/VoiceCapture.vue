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
import { aiWorkspace, type CorrectMode } from '@/services/aiWorkspace'
import { useChat } from '@/features/chat/store'
import { createRecorder, fmtElapsed, recordingSupported, type SpeechLang } from './recorder'
import { addTerm, guardChanges, removeTerm, vocabulary } from './vocabulary'

defineProps<{ mode?: 'dictate' }>()
const emit = defineEmits<{ close: []; use: [text: string]; extract: [text: string] }>()
const chat = useChat()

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
  <div class="scrim" @click.self="emit('close')">
    <section class="vc glass-strong" role="dialog" aria-label="Voice" @keydown.esc="emit('close')">
      <header class="flex items-center gap-2">
        <AIActivityBubble provider="anthropic" :state="bubble" :size="34" label="Voice" />
        <span class="flex-1 font-[650]">Voice</span>
        <button class="x" aria-label="Close" @click="emit('close')"><span class="ms text-[19px]">close</span></button>
      </header>

      <div class="flex flex-wrap gap-1" role="radiogroup" aria-label="Language">
        <button v-for="l in LANGS" :key="l.k" role="radio" :aria-checked="lang === l.k" class="chip" :class="{ on: lang === l.k }" :disabled="r.status === 'recording'" @click="setLang(l.k)">{{ l.l }}</button>
      </div>

      <!-- recorder -->
      <div class="rec">
        <template v-if="recordingSupported()">
          <button v-if="r.status !== 'recording' && r.status !== 'paused'" class="big" aria-label="Start recording" @click="start(), (original = ''), (improved = '')"><span class="ms">mic</span></button>
          <template v-else>
            <button class="big live" :aria-label="r.status === 'paused' ? 'Resume' : 'Pause'" :style="{ '--lvl': r.level }" @click="r.status === 'paused' ? resume() : pause()"><span class="ms">{{ r.status === 'paused' ? 'play_arrow' : 'pause' }}</span></button>
            <button class="sm" aria-label="Stop" @click="finish"><span class="ms">stop</span></button>
            <button class="sm" aria-label="Cancel recording" @click="cancel()"><span class="ms">delete</span></button>
          </template>
          <span class="font-mono text-[.9em]" aria-live="off">{{ fmtElapsed(r.elapsed) }}</span>
        </template>
        <span v-else class="text-[.84em] text-text3">This browser can’t record audio.</span>
        <span class="flex-1" />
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
      <div v-if="original || r.status === 'stopped'" class="grid gap-2" :class="{ 'md:grid-cols-2': !!improved }">
        <label class="lb">Original{{ improved ? '' : ' (edit freely)' }}
          <textarea v-model="original" rows="5" class="fld" aria-label="Original transcript" v-writing="{ id: 'voice:original' }" />
        </label>
        <label v-if="improved" class="lb">{{ MODES.find((m) => m.k === improvedMode)?.l }}
          <textarea v-model="improved" rows="5" class="fld" aria-label="Improved text" />
        </label>
      </div>
      <ul v-if="flags.length" class="m-0 flex list-none flex-col gap-1 rounded-r3 p-2 text-[.8em]" role="alert" style="background: color-mix(in oklch, var(--warn) 14%, transparent)">
        <li class="font-[650]">Check these: they were in your original but changed or went missing</li>
        <li v-for="f in flags" :key="f">· {{ f }}</li>
      </ul>
      <div v-if="improved" class="flex justify-end gap-2">
        <button class="btn" @click="reject">Keep original</button>
        <button class="btn strong" @click="accept">Use this version</button>
      </div>
      <div v-else-if="original.trim()" class="flex flex-wrap gap-1">
        <button v-for="m in MODES" :key="m.k" class="chip" :disabled="!!busy" @click="improve(m.k)"><span class="ms text-[15px]">{{ m.i }}</span>{{ m.l }}</button>
        <select v-model="target" class="chip" aria-label="Translate to">
          <option value="en">→ English</option>
          <option value="te">→ తెలుగు</option>
          <option value="hi">→ हिन्दी</option>
        </select>
      </div>

      <!-- vocabulary -->
      <button class="lnk self-start" :aria-expanded="showVocab" @click="showVocab = !showVocab">Project vocabulary ({{ vocabulary.length }})</button>
      <div v-if="showVocab" class="flex flex-wrap items-center gap-1">
        <span v-for="v in vocabulary" :key="v" class="chip">{{ v }}<button class="cx" :aria-label="`Remove ${v}`" @click="removeTerm(v)"><span class="ms text-[13px]">close</span></button></span>
        <form class="flex gap-1" @submit.prevent="addTerm(newTerm), (newTerm = '')">
          <input v-model="newTerm" aria-label="New term" placeholder="Add a term" class="fld h-7 w-32 py-0" />
        </form>
      </div>

      <footer class="flex flex-wrap items-center justify-end gap-2">
        <button class="btn" :disabled="!finalText" @click="emit('extract', finalText)"><span class="ms text-[16px]">add_task</span>Tasks &amp; notes</button>
        <button class="btn strong" :disabled="!finalText" @click="emit('use', finalText)">Use in chat</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 35;
  display: grid;
  place-items: center;
  padding: 12px;
  background: color-mix(in oklch, var(--bg) 40%, transparent);
}
.vc {
  display: flex;
  width: min(640px, 100%);
  max-height: 100%;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding: 14px;
  border-radius: var(--r1);
  box-shadow: var(--edge), var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.rec {
  display: flex;
  align-items: center;
  gap: 10px;
}
.big {
  --lvl: 0;
  display: grid;
  width: 56px;
  height: 56px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  cursor: pointer;
}
.big .ms {
  font-size: 28px;
}
.big.live {
  background: var(--bad);
  color: #fff;
  box-shadow: 0 0 0 calc(4px + var(--lvl) * 12px) color-mix(in oklch, var(--bad) 25%, transparent);
  transition: box-shadow 0.08s linear;
}
.sm {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--fill);
  color: var(--text);
  cursor: pointer;
}
.chip {
  display: inline-flex;
  height: 30px;
  align-items: center;
  gap: 4px;
  padding: 0 10px;
  border: 0;
  border-radius: 15px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.chip.on {
  background: var(--accent-soft);
  color: var(--accent);
}
.chip:disabled {
  opacity: 0.5;
}
.cx {
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border: 0;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
}
.fld {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--sep);
  border-radius: 10px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-size: 0.9em;
}
.lb {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.76em;
  color: var(--text3);
}
.x {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.btn {
  display: inline-flex;
  height: 38px;
  align-items: center;
  gap: 5px;
  padding: 0 16px;
  border: 0;
  border-radius: 19px;
  background: var(--fill);
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
}
.btn.strong {
  background: var(--accent);
  color: var(--on-accent);
}
.btn:disabled {
  opacity: 0.45;
}
.lnk {
  border: 0;
  background: none;
  color: var(--accent);
  font-size: 0.8em;
  font-weight: 650;
  cursor: pointer;
}
@media (prefers-reduced-motion: reduce) {
  .big.live {
    transition: none;
  }
}
</style>
