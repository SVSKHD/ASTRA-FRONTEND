<script setup lang="ts">
/**
 * Create a course: say or type what you want to learn. Aureon designs a syllabus (one AI call),
 * checks it, looks for courses and concepts you already have and lists prerequisites; nothing is
 * studied until you approve it. A spoken request is transcribed by Aureon's Whisper and shown
 * in the box first, so you see exactly what will be sent. Misspellings are corrected in the box when
 * you send: if anything changed it stops there once, so you can check it, undo it, or send.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { aiWorkspace } from '@/services/aiWorkspace'
import { createRecorder, recordingSupported } from '@/features/audio/recorder'
import { begin, finish, step } from '../activity'
import { useLearning } from '../store'
import { useMentor } from '../mentor'
import { useCourses } from '../courses/store'
import { correctRequest } from '../courses/spelling'
import type { CourseLevel } from '../courses/types'

const ui = useUi()
const L = useLearning()
const M = useMentor()
const C = useCourses()
const p = computed(() => (ui.props.learnCreateCourse ?? {}) as { text?: string; level?: CourseLevel })
const text = ref('')
const level = ref<CourseLevel | 'any'>('any')
const voice = ref(false)
const sending = ref(false)
const err = ref('')
/** the last automatic correction, and the text that needs no further check */
const fixed = ref<{ before: string; list: { from: string; to: string }[] } | null>(null)
let checked = ''
const phase = ref<'idle' | 'recording' | 'transcribing'>('idle')
const rec = createRecorder(() => L.prefs?.mentor_language ?? 'en')
const canListen = recordingSupported()
watch(
  p,
  (v) => {
    text.value = v.text ?? ''
    level.value = v.level ?? 'any'
    voice.value = false
    err.value = ''
    fixed.value = null
    checked = ''
  },
  { immediate: true },
)
void M.loadStatus()
void C.load() // the catalogue's technology names
const blocked = computed(() => (M.mode === 'exam' ? null : M.blocked))
const LEVELS = [
  { k: 'any' as const, l: 'Let it decide' },
  { k: 'beginner' as const, l: 'Beginner' },
  { k: 'intermediate' as const, l: 'Intermediate' },
  { k: 'advanced' as const, l: 'Advanced' },
  { k: 'expert' as const, l: 'Expert' },
]

async function mic() {
  if (phase.value === 'recording') return stopMic()
  err.value = ''
  await rec.start()
  if (rec.r.status === 'recording') phase.value = 'recording'
  else err.value = rec.r.error || 'The microphone could not start.'
}
async function stopMic() {
  rec.stop()
  await new Promise((r) => setTimeout(r, 60))
  const blob = rec.r.blob
  const live = (rec.r.text + ' ' + rec.r.interim).trim()
  phase.value = 'transcribing'
  const e = begin('Transcribe your request', { reason: 'Speech to text on Aureon’s own Whisper (no AI provider)', state: 'understanding' })
  step(e, 'Audio sent to Aureon')
  try {
    if (!blob || blob.size < 800) throw new Error('Nothing was recorded.')
    const t = await aiWorkspace.transcribe(blob, 'course-request.webm', L.prefs?.mentor_language ?? 'en')
    if (!t.text.trim()) throw new Error('No speech was found in the recording.')
    text.value = (text.value ? text.value + ' ' : '') + t.text.trim()
    voice.value = true
    step(e, 'Text received')
    finish(e, true)
  } catch (x) {
    if (live) {
      text.value = (text.value ? text.value + ' ' : '') + live
      voice.value = true
      step(e, 'Aureon could not transcribe; using the browser’s live recognition')
      finish(e, true)
    } else {
      finish(e, false, (x as Error).message)
      err.value = (x as Error).message
    }
  } finally {
    rec.reset()
    phase.value = 'idle'
  }
}
onBeforeUnmount(() => phase.value === 'recording' && rec.cancel())

/** correct the box; true when something changed */
function correct(): boolean {
  const t = text.value.trim()
  if (t === checked) return false
  const r = correctRequest(t, C.catalog?.technologies.map((x) => x.name))
  checked = r.text
  if (!r.fixes.length) return false
  fixed.value = { before: t, list: r.fixes }
  text.value = r.text
  return true
}
function undoFix() {
  if (!fixed.value) return
  text.value = checked = fixed.value.before // sent as typed from now on
  fixed.value = null
}
watch(text, (v) => v.trim() !== checked && (fixed.value = null))

async function submit() {
  if (text.value.trim().length < 3 || sending.value || blocked.value || correct()) return
  const t = text.value.trim()
  sending.value = true
  err.value = ''
  try {
    await C.create(t, level.value === 'any' ? null : level.value, voice.value)
    L.section = 'courses'
    ui.close('learnCreateCourse')
  } catch (x) {
    err.value = (x as Error).message
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <GlassDialog name="learnCreateCourse" label="Create a course" icon="auto_stories" size="M">
    <p class="m-0 text-[.86em] text-text2">Say or type what you want to learn. Aureon designs a syllabus for you to review, change and approve; lessons are written one at a time and checked before you can study them.</p>
    <label class="flex flex-col gap-1.5">
      <span class="label">What do you want to learn?</span>
      <textarea v-model="text" class="field min-h-[96px] resize-y" maxlength="2000" placeholder="e.g. Teach me Rust ownership and borrowing, I know JavaScript" spellcheck="true" v-writing="{ id: 'newcourse:request' }" data-course-request @keydown.meta.enter="submit" @keydown.ctrl.enter="submit" />
    </label>
    <p v-if="fixed" role="status" class="m-0 flex flex-wrap items-center gap-2 text-[.84em] text-text2" data-course-fixed>
      <span class="ms text-[18px] text-accent">spellcheck</span>
      <span class="min-w-0 flex-1">Corrected {{ fixed.list.map((x) => `“${x.from}” to “${x.to}”`).join(', ') }}. Check it, then send.</span>
      <button type="button" class="chip" @click="undoFix">Undo</button>
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <button v-if="canListen" class="btn btn-quiet" :aria-pressed="phase === 'recording'" :disabled="phase === 'transcribing'" data-course-mic @click="mic">
        <span class="ms text-[18px]" :class="phase === 'recording' ? 'text-bad' : ''">{{ phase === 'recording' ? 'stop_circle' : 'mic' }}</span>
        {{ phase === 'recording' ? 'Stop and transcribe' : phase === 'transcribing' ? 'Transcribing on Aureon…' : 'Speak your request' }}
      </button>
      <span v-if="voice" class="text-[.76em] text-text3">Heard by voice: check the text before sending.</span>
    </div>
    <div class="flex flex-col gap-1.5">
      <span class="label">Level</span>
      <div class="overflow-x-auto [scrollbar-width:none]"><SegmentedControl v-model="level" :options="LEVELS" label="Course level" small /></div>
    </div>
    <p v-if="blocked" role="status" class="m-0 text-[.84em] text-warn">{{ blocked }}</p>
    <p v-if="err" role="alert" class="m-0 text-[.84em] text-bad">{{ err }}</p>
    <p class="m-0 text-[.76em] text-text3">One AI call designs the syllabus{{ M.status?.model ? ` (${M.status.provider} · ${M.status.model})` : '' }}; it is checked on Aureon and counted against the Learning AI budget. Your existing course titles are sent so it can avoid repeating them.</p>
    <template #footer>
      <button class="btn btn-quiet" @click="ui.close('learnCreateCourse')">Cancel</button>
      <button class="btn btn-primary" :disabled="text.trim().length < 3 || sending || !!blocked || phase !== 'idle'" data-course-submit @click="submit">
        {{ sending ? 'Sending…' : 'Design the syllabus' }}
      </button>
    </template>
  </GlassDialog>
</template>
