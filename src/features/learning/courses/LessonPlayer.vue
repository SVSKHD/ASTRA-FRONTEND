<script setup lang="ts">
/**
 * Studying a published lesson. Learn: explanation, syntax, the example with a step-by-step trace
 * (or its labelled parts), common mistakes, a memory technique, official docs, extra examples.
 * Practice: the checked exercises, one at a time, with feedback. Assessment: the same exercises,
 * no feedback and no mentor until you submit; recorded in exam mode. Exercises in a language that
 * can't run here are shown as worked examples and never graded.
 *
 * From here: learn it with the Mentor (the lesson becomes its context), add the lesson's
 * flashcards to the Memory Lab, save it as a note, or schedule a review task.
 */
import { computed, reactive, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { addDays, toISO } from '@/lib/date'
import { createTask, newTaskForm } from '@/features/todo/tasks'
import { useNotes } from '@/features/notes/store'
import CodePane from '../viz/CodePane.vue'
import { useLearning } from '../store'
import { useMentor } from '../mentor'
import { useCourses, gradable, type Answer } from './store'
import ExerciseCard from './ExerciseCard.vue'
import type { Exercise } from './types'

type View = 'learn' | 'practice' | 'exam'
const ui = useUi()
const L = useLearning()
const M = useMentor()
const C = useCourses()
const c = computed(() => C.course!)
const les = computed(() => C.lesson!)
const content = computed(() => les.value.content!)
const view = ref<View>('learn')
const stepIx = ref(0)
const part = ref<string | null>(null)
const ask = ref('')
const answers = reactive<Record<string, string | number | null>>({})
const results = reactive<Record<string, Answer | null>>({})
const shown = reactive<Record<string, boolean>>({})
const attempts = reactive<Record<string, number>>({})
const checking = ref<string | null>(null)
const pIx = ref(0)
const flipped = reactive<Record<number, boolean>>({})
const submitted = ref(false)
const examBusy = ref(false)

const exercises = computed(() => content.value.exercises.filter((e) => gradable(e, les.value.checks)))
const examples = computed(() => content.value.exercises.filter((e) => les.value.checks[e.id]?.status === 'not_runnable'))
const published = computed(() => c.value.lessons.filter((x) => x.published))
const ix = computed(() => published.value.findIndex((x) => x.id === les.value.id))
const steps = computed(() => (content.value.visual.kind === 'trace' ? content.value.visual.steps : []))
const line = computed(() => steps.value[stepIx.value]?.line ?? null)
const paragraphs = computed(() => content.value.explanation.split(/\n{2,}/).filter(Boolean))
const score = computed(() => {
  const r = exercises.value.map((e) => results[e.id]).filter(Boolean) as Answer[]
  return { n: r.length, ok: r.filter((x) => x.ok).length }
})

function reset() {
  for (const k of Object.keys(answers)) delete answers[k]
  for (const k of Object.keys(results)) delete results[k]
  for (const k of Object.keys(shown)) delete shown[k]
  for (const e of content.value?.exercises ?? []) {
    answers[e.id] = e.kind === 'fix_bug' ? e.code : e.kind === 'concept_check' || e.kind === 'concept_compare' ? null : ''
    attempts[e.id] = attempts[e.id] ?? 0
  }
  submitted.value = false
  pIx.value = 0
  for (const k of Object.keys(flipped)) delete flipped[Number(k)]
  stepIx.value = 0
  part.value = null
}
watch(() => les.value?.id, reset, { immediate: true })
watch(view, (v, old) => (v === 'exam' || old === 'exam') && reset())

async function check(e: Exercise, mode: 'practice' | 'exam') {
  checking.value = e.id
  attempts[e.id] = (attempts[e.id] ?? 0) + 1
  try {
    results[e.id] = await C.answer(e, answers[e.id] ?? '', { mode, solutionShown: !!shown[e.id], attempt: attempts[e.id] })
  } catch (x) {
    ui.toast((x as Error).message, 'error')
  } finally {
    checking.value = null
  }
}
async function submitExam() {
  examBusy.value = true
  for (const e of exercises.value) await check(e, 'exam')
  submitted.value = true
  examBusy.value = false
}
function go(d: -1 | 1) {
  const next = published.value[ix.value + d]
  if (next) void C.openLesson(next.id)
}
function mentor() {
  const k = content.value
  const step = steps.value[stepIx.value]
  M.mode = 'mentor'
  M.fromLesson({
    concept: les.value.concept_id,
    code: k.example,
    language: k.example_language || c.value.language,
    lesson: `${c.value.title} › ${les.value.title}. ${k.explanation.slice(0, 1500)}${step ? `\nStep ${stepIx.value + 1}: line ${step.line}, ${step.note}` : ''}`,
    part: part.value,
    parts: k.visual.parts.map((p) => p.id),
  })
  L.section = 'mentor'
}
async function toMemory() {
  const n = await C.cardsToMemoryLab()
  if (n) ui.toast(`${n} card${n === 1 ? '' : 's'} added to the Memory Lab`, 'style')
}
function asNote() {
  const k = content.value
  const md = [
    `# ${les.value.title}`,
    `_${c.value.title} · ${c.value.technology_name}_`,
    ...paragraphs.value,
    k.syntax ? '## Syntax\n\n```\n' + k.syntax + '\n```' : '',
    '## Example\n\n```' + (k.example_language || '') + '\n' + k.example + '\n```',
    k.mistakes.length ? '## Common mistakes\n\n' + k.mistakes.map((m) => `- ${m}`).join('\n') : '',
    k.memory ? '## Remember it\n\n' + k.memory : '',
    k.docs.length ? '## Documentation\n\n' + k.docs.map((d) => `- [${d.title}](${d.url})`).join('\n') : '',
  ].filter(Boolean)
  useNotes().newNote({ title: les.value.title, md: md.join('\n\n'), tags: ['learning'] })
}
function scheduleReview() {
  const f = newTaskForm({ title: `Review: ${les.value.title}`, date: addDays(toISO(new Date()), 1), tags: ['learning'] })
  f.desc = `${c.value.title} — revisit this lesson and answer its exercises from memory.`
  if (createTask(f)) ui.toast('Review task added for tomorrow', 'task_alt')
}
async function sendMore() {
  if (ask.value.trim().length < 3) return
  await C.more(ask.value.trim())
  ask.value = ''
}
const VIEWS = [
  { k: 'learn' as const, l: 'Learn' },
  { k: 'practice' as const, l: 'Practice' },
  { k: 'exam' as const, l: 'Assessment' },
]
</script>

<template>
  <ScrollArea content-class="lp" data-lesson-player>
    <header class="head">
      <button class="icon-btn" aria-label="Back to the course" @click="C.lesson = null"><span class="ms text-[20px]">arrow_back</span></button>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-[.78em] text-text3">{{ c.title }}, lesson {{ ix + 1 }} of {{ published.length }}</span>
        <h2 class="m-0 text-[1.2em] font-[720] leading-tight tracking-[-0.01em]">{{ les.title }}</h2>
      </div>
      <button class="icon-btn" :disabled="ix <= 0" aria-label="Previous lesson" @click="go(-1)"><span class="ms text-[20px]">chevron_left</span></button>
      <button class="icon-btn" :disabled="ix >= published.length - 1" aria-label="Next lesson" @click="go(1)"><span class="ms text-[20px]">chevron_right</span></button>
    </header>
    <div class="flex flex-wrap items-center gap-2">
      <SegmentedControl v-model="view" :options="VIEWS" label="Lesson view" small />
      <span class="flex-1" />
      <button v-if="view !== 'exam'" class="btn btn-quiet" data-learn-mentor @click="mentor"><span class="ms text-[18px]">record_voice_over</span>Learn with the mentor</button>
    </div>

    <!-- Learn: reading column + the example beside it on wide screens -->
    <div v-if="view === 'learn'" class="learn">
      <div class="read">
        <section class="prose">
          <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
        </section>
        <section v-if="content.syntax" class="flex flex-col gap-1.5">
          <h3 class="h">Syntax</h3>
          <CodePane :code="content.syntax" :line="null" label="Syntax" />
        </section>
        <section v-if="content.mistakes.length" class="flex flex-col gap-1.5">
          <h3 class="h">Common mistakes</h3>
          <ul class="m-0 flex flex-col gap-1 pl-5 text-[.92em]"><li v-for="m in content.mistakes" :key="m">{{ m }}</li></ul>
        </section>
        <section v-if="content.memory" class="memory">
          <span class="ms text-[22px] text-accent">psychology</span>
          <span class="text-[.92em]"><b class="font-[680]">Remember it.</b> {{ content.memory }}</span>
        </section>
        <section v-if="content.flashcards.length" class="flex flex-col gap-1.5" aria-label="Flashcards">
          <h3 class="h">Flashcards</h3>
          <div class="cards">
            <button v-for="(f, i) in content.flashcards" :key="i" class="flash" :aria-pressed="!!flipped[i]" @click="flipped[i] = !flipped[i]">
              <span class="text-[.72em] text-text3">{{ flipped[i] ? 'Answer' : 'Question' }}</span>
              <span class="text-[.9em]">{{ flipped[i] ? f.back : f.front }}</span>
            </button>
          </div>
        </section>
        <section v-if="examples.length" class="flex flex-col gap-2">
          <h3 class="h">Worked examples</h3>
          <p class="m-0 text-[.78em] text-text3">{{ c.language }} can’t run in your browser yet, so these are shown with their {{ c.source === 'pack' ? 'verified ' : '' }}answers and not graded.</p>
          <div v-for="e in examples" :key="e.id" class="flex flex-col gap-1">
            <span class="text-[.88em]">{{ e.prompt }}</span>
            <CodePane v-if="e.code" :code="e.code" :line="null" label="Code" />
            <CodePane v-if="e.solution" :code="e.solution" :line="null" label="Solution" />
            <span v-if="e.answer" class="text-[.84em] text-text2">Prints: <code class="whitespace-pre-wrap">{{ e.answer }}</code></span>
          </div>
        </section>
        <section v-if="les.extras.length" class="flex flex-col gap-2">
          <h3 class="h">More on this</h3>
          <div v-for="(x, i) in les.extras" :key="i" class="flex flex-col gap-1">
            <span class="text-[.9em] font-[620]">{{ x.title }}</span>
            <p class="m-0 text-[.9em] text-text2">{{ x.text }}</p>
            <CodePane v-if="x.code" :code="x.code" :line="null" :label="x.title" />
            <span class="text-[.72em] text-text3">Added when you asked “{{ x.ask }}”{{ x.checked ? '' : '; its code was not run' }}</span>
          </div>
        </section>
        <div v-if="c.source !== 'pack'" class="flex gap-2">
          <input v-model="ask" class="field" maxlength="600" placeholder="Ask for another explanation or example" @keydown.enter="sendMore" />
          <button class="btn btn-quiet flex-none" :disabled="ask.trim().length < 3 || C.busy" @click="sendMore">Ask</button>
        </div>
        <section v-if="content.docs.length" class="flex flex-col gap-1">
          <h3 class="h">Official documentation</h3>
          <a v-for="d in content.docs" :key="d.url" :href="d.url" target="_blank" rel="noopener noreferrer" class="truncate text-[.88em] text-accent">{{ d.title }}</a>
        </section>
        <button class="btn btn-primary self-start" data-to-practice @click="view = 'practice'"><span class="ms text-[18px]">fitness_center</span>Practise this lesson</button>
      </div>
      <aside class="side" aria-label="Example">
        <div class="stick">
          <h3 class="h">{{ content.visual.kind === 'trace' ? 'Example, step by step' : 'Example' }}</h3>
          <CodePane :code="content.example" :line="line" label="Example" :clickable="steps.length > 0" @line="(n) => (stepIx = Math.max(0, steps.findIndex((s) => s.line === n)))" />
          <div v-if="steps.length" class="trace" data-trace>
            <button class="icon-btn" :disabled="stepIx === 0" aria-label="Previous step" @click="stepIx--"><span class="ms text-[19px]">skip_previous</span></button>
            <span class="min-w-0 flex-1 text-[.88em]" aria-live="polite"><span class="text-text3 tabular-nums">{{ stepIx + 1 }}/{{ steps.length }} · line {{ steps[stepIx].line }}</span> — {{ steps[stepIx].note }}</span>
            <button class="icon-btn" :disabled="stepIx >= steps.length - 1" aria-label="Next step" @click="stepIx++"><span class="ms text-[19px]">skip_next</span></button>
          </div>
          <p v-if="steps.length" class="m-0 text-[.72em] text-text3">The steps are the lesson’s explanation of the example, not a recording of it running.</p>
          <div v-if="content.visual.kind === 'parts'" class="flex flex-wrap gap-1.5">
            <button v-for="p in content.visual.parts" :key="p.id" class="chip" :aria-pressed="part === p.id" @click="part = part === p.id ? null : p.id">{{ p.label }}</button>
          </div>
          <p v-if="part" class="m-0 text-[.88em] text-text2">{{ content.visual.parts.find((p) => p.id === part)?.explain }}</p>
        </div>
      </aside>
    </div>

    <!-- Practice: one exercise at a time -->
    <template v-else-if="view === 'practice'">
      <p v-if="!exercises.length" class="m-0 text-[.88em] text-text3">This lesson has no exercises that could be checked here.</p>
      <template v-else>
        <nav class="strip" aria-label="Exercises">
          <button v-for="(e, i) in exercises" :key="e.id" class="pip" :class="{ on: i === pIx, ok: results[e.id]?.ok, no: results[e.id] && !results[e.id]!.ok }" :aria-current="i === pIx ? 'step' : undefined" :aria-label="`Exercise ${i + 1}${results[e.id] ? (results[e.id]!.ok ? ', correct' : ', not correct') : ''}`" @click="pIx = i">{{ i + 1 }}</button>
          <span class="ml-auto text-[.8em] text-text3 tabular-nums">{{ score.ok }} of {{ exercises.length }} correct</span>
        </nav>
        <ExerciseCard
          v-for="(e, i) in exercises"
          v-show="i === pIx"
          :key="e.id"
          v-model="answers[e.id]"
          :e="e"
          :n="i + 1"
          :exam="false"
          :result="results[e.id] ?? null"
          :busy="checking === e.id"
          :shown="!!shown[e.id]"
          @check="check(e, 'practice')"
          @reveal="shown[e.id] = true"
        />
        <div class="flex items-center gap-2">
          <button class="btn btn-quiet" :disabled="pIx === 0" @click="pIx--">Previous</button>
          <span class="flex-1" />
          <button v-if="pIx < exercises.length - 1" class="btn btn-quiet" data-next-exercise @click="pIx++">Next exercise</button>
          <button v-else class="btn btn-primary" @click="view = 'exam'">Take the assessment</button>
        </div>
      </template>
    </template>

    <!-- Assessment -->
    <template v-else>
      <p class="m-0 text-[.86em] text-text2">Answer everything, then submit. No feedback and no mentor until you do; your answers are recorded as an assessment.</p>
      <p v-if="!exercises.length" class="m-0 text-[.88em] text-text3">This lesson has no exercises that could be checked here.</p>
      <ExerciseCard
        v-for="(e, i) in exercises"
        :key="e.id"
        v-model="answers[e.id]"
        :e="e"
        :n="i + 1"
        :exam="true"
        :result="submitted ? (results[e.id] ?? null) : null"
        :busy="checking === e.id"
        :shown="false"
        @check="check(e, 'exam')"
      />
      <div v-if="exercises.length" class="flex items-center gap-2">
        <span v-if="submitted" class="text-[.95em] font-[680]" data-exam-score>{{ score.ok }} of {{ score.n }} correct</span>
        <span class="flex-1" />
        <button v-if="!submitted" class="btn btn-primary" :disabled="examBusy || exercises.some((e) => answers[e.id] === null || answers[e.id] === '')" data-submit-exam @click="submitExam">
          {{ examBusy ? 'Checking…' : 'Submit the assessment' }}
        </button>
        <button v-else class="btn btn-quiet" @click="reset">Take it again</button>
      </div>
    </template>

    <footer class="tools">
      <button v-if="content.flashcards.length" class="btn btn-quiet" data-to-memory @click="toMemory"><span class="ms text-[18px]">style</span>Add {{ content.flashcards.length }} card{{ content.flashcards.length === 1 ? '' : 's' }} to the Memory Lab</button>
      <button class="btn btn-quiet" @click="asNote"><span class="ms text-[18px]">note_add</span>Save as a note</button>
      <button class="btn btn-quiet" @click="scheduleReview"><span class="ms text-[18px]">event</span>Review tomorrow</button>
    </footer>
  </ScrollArea>
</template>

<style scoped>
:deep(.lp) {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 10px 12px 56px;
}
@media (min-width: 768px) {
  :deep(.lp) {
    padding: 14px 20px 64px;
  }
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.learn {
  display: grid;
  gap: 18px;
  align-items: start;
}
@media (min-width: 1024px) {
  .learn {
    grid-template-columns: minmax(0, 1fr) minmax(0, 440px);
  }
  .stick {
    position: sticky;
    top: 8px;
  }
}
.read {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 18px;
}
.prose {
  display: flex;
  max-width: 68ch;
  flex-direction: column;
  gap: 10px;
  font-size: 1em;
  line-height: 1.65;
}
.prose p {
  margin: 0;
  text-wrap: pretty;
}
.side {
  min-width: 0;
}
.stick {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 62%, transparent);
}
.trace {
  display: flex;
  align-items: center;
  gap: 6px;
}
.h {
  margin: 0;
  font-size: 0.9em;
  font-weight: 680;
}
.memory {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--r2);
  background: color-mix(in oklch, var(--accent) 9%, var(--fill));
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 8px;
}
.flash {
  display: flex;
  min-height: 84px;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r3);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.flash[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--sep));
  background: var(--accent-soft);
}
.strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pip {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1.5px solid var(--sep);
  border-radius: 99px;
  background: transparent;
  color: var(--text2);
  font: inherit;
  font-size: 0.8em;
  font-weight: 650;
  cursor: pointer;
}
.pip.on {
  border-color: var(--accent);
  color: var(--accent);
}
.pip.ok {
  border-color: var(--ok);
  background: var(--ok);
  color: #fff;
}
.pip.no {
  border-color: var(--bad);
  color: var(--bad);
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--sep);
}
</style>
