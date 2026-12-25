<script setup lang="ts">
/**
 * One course: its syllabus with each lesson's real state (planned, being written, checked,
 * failed, published) and your measured level per concept; what Aureon found before you approved
 * it (similar courses, concepts you already have, prerequisites, documentation); the job that is
 * writing it. Edits are deterministic and checked on Aureon; a revision is shown as a diff to
 * accept or reject, and concept ids you keep keep their progress.
 */
import { computed, ref } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useLearning } from '../store'
import { useCourses } from './store'
import JobProgress from './JobProgress.vue'
import type { CourseLevel, LessonRow, LessonStatus, PlanModule } from './types'

const L = useLearning()
const C = useCourses()
const c = computed(() => C.course!)
const editing = ref(false)
const newLesson = ref<Record<string, string>>({})
const practice = ref('')
const reviseText = ref('')
const showRevise = ref(false)

const rows = computed(() => new Map(c.value.lessons.map((l) => [l.concept_id, l])))
const row = (id: string) => rows.value.get(id)
const STATUS: Record<LessonStatus, { t: string; i: string; cls: string }> = {
  planned: { t: 'Planned', i: 'radio_button_unchecked', cls: 'text-text3' },
  generating: { t: 'Being written', i: 'pending', cls: 'text-accent' },
  generated: { t: 'Checking its code', i: 'science', cls: 'text-accent' },
  validated: { t: 'Checked, not published', i: 'verified', cls: 'text-ok' },
  failed: { t: 'Failed the checks', i: 'error', cls: 'text-bad' },
  removed: { t: 'Removed', i: 'block', cls: 'text-text3' },
}
const LEVEL_TEXT: Record<string, string> = { new: 'New', learning: 'Learning', practising: 'Practising', proficient: 'Proficient', mastered: 'Mastered' }
const state = (r?: LessonRow) => (r?.published ? { t: 'Ready to study', i: 'check_circle', cls: 'text-ok' } : r ? STATUS[r.status] : STATUS.planned)
const draft = computed(() => c.value.status === 'draft')
const planned = computed(() => c.value.plan.modules.reduce((n, m) => n + m.lessons.length, 0))
const lessonsOf = (m: PlanModule) => m.lessons.map((x) => ({ ...x, r: row(x.concept_id) }))
const pending = (m: PlanModule) => !draft.value && m.lessons.some((x) => ['planned', 'failed', undefined].includes(row(x.concept_id)?.status))
const failed = computed(() => c.value.lessons.filter((x) => x.status === 'failed').map((x) => x.concept_id))
const toPublish = computed(() => c.value.lessons.filter((x) => x.status === 'validated' && !x.published).length)
const running = computed(() => C.job?.status === 'running' && C.job.course_id === c.value.id)
const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))

function move(i: number, d: -1 | 1) {
  const mods = c.value.plan.modules.map((m) => ({ key: m.key }))
  const j = i + d
  if (j < 0 || j >= mods.length) return
  ;[mods[i], mods[j]] = [mods[j], mods[i]]
  void C.edit({ modules: mods })
}
function moveLesson(m: PlanModule, i: number, d: -1 | 1) {
  const ids = m.lessons.map((x) => x.concept_id)
  const j = i + d
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  void C.edit({ modules: c.value.plan.modules.map((x) => (x.key === m.key ? { key: x.key, lessons: ids } : { key: x.key })) })
}
async function addLesson(m: PlanModule) {
  const t = (newLesson.value[m.key] ?? '').trim()
  if (t.length < 2) return
  if (await C.edit({ add_lesson: { module: m.key, title: t } })) newLesson.value[m.key] = ''
}
async function addPractice() {
  const items = practice.value.split(/[,\n]/).map((s) => s.trim()).filter((s) => s.length > 1).slice(0, 10)
  if (!items.length) return
  if (await C.edit({ add_module: { title: 'Practice: ' + items[0], kind: 'practice', lessons: items } })) practice.value = ''
}
async function sendRevise() {
  if (reviseText.value.trim().length < 3) return
  await C.revise(reviseText.value.trim())
  reviseText.value = ''
  showRevise.value = false
}
function study(r?: LessonRow | null) {
  if (r?.published) void C.openLesson(r.id)
}
const diff = computed(() => c.value.pending_plan?._diff ?? null)
const titleOf = (id: string) => c.value.plan.modules.flatMap((m) => m.lessons).find((x) => x.concept_id === id)?.title ?? c.value.pending_plan?.modules.flatMap((m) => m.lessons).find((x) => x.concept_id === id)?.title ?? id
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-4 p-3 pb-12 md:p-4" data-course-view>
    <div class="flex items-start gap-2">
      <button class="icon-btn" aria-label="Back to courses" @click="C.close()"><span class="ms text-[20px]">arrow_back</span></button>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 class="m-0 text-[1.08em] font-[680] [text-wrap:balance]">{{ c.title }}</h2>
        <span class="text-[.8em] text-text3">{{ c.technology_name }} · <span class="capitalize">{{ c.level }}</span> · version {{ c.version }}</span>
      </div>
      <button v-if="!draft && C.resumeLesson" class="btn btn-primary flex-none" data-resume @click="study(C.resumeLesson)">
        <span class="ms text-[18px]">play_arrow</span>{{ c.last_concept ? 'Continue' : 'Start' }}
      </button>
    </div>
    <p class="m-0 text-[.88em] text-text2 [text-wrap:pretty]">{{ c.objective }}</p>

    <div class="flex flex-wrap gap-1.5 text-[.78em]" data-course-availability>
      <span v-if="draft" class="chip pointer-events-none">{{ planned }} lessons planned · nothing to study until you approve</span>
      <span v-else class="chip pointer-events-none" :class="c.availability.state === 'full' ? 'text-ok' : ''">{{ c.availability.published }} of {{ c.availability.lessons }} lessons ready to study</span>
      <span v-if="c.availability.failed" class="chip pointer-events-none text-bad">{{ c.availability.failed }} failed the checks</span>
      <span v-if="c.run === 'javascript'" class="chip pointer-events-none">Code runs here, in a sandbox</span>
      <span v-else-if="c.language !== 'none'" class="chip pointer-events-none">{{ c.language }} can’t run here yet: code is shown as worked examples and isn’t graded</span>
    </div>

    <JobProgress v-if="C.job && C.job.course_id === c.id && (running || C.job.status === 'failed' || C.validating)" :job="C.job" :validating="!!C.validating" />

    <!-- what Aureon found before approval -->
    <section v-if="draft || c.review.duplicates?.courses.length || c.review.prerequisites?.length" class="card" aria-label="Before you start">
      <h3 class="label m-0">Before you start</h3>
      <ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-[.84em]">
        <li v-for="d in c.review.duplicates?.courses ?? []" :key="d.id" class="flex gap-2"><span class="ms text-[17px] text-warn">content_copy</span><span>Similar to your course “{{ d.title }}” ({{ d.why }}).</span></li>
        <li v-for="d in c.review.duplicates?.concepts ?? []" :key="d.concept_id" class="flex gap-2"><span class="ms text-[17px] text-text3">link</span><span>{{ titleOf(d.concept_id) }}: also in “{{ d.course }}” ({{ d.why }}).</span></li>
        <li v-if="!c.review.duplicates?.courses.length && !c.review.duplicates?.concepts.length" class="flex gap-2"><span class="ms text-[17px] text-ok">check</span><span>No similar course or repeated concept among yours.</span></li>
        <li v-for="p in c.review.prerequisites ?? []" :key="p.text" class="flex gap-2">
          <span class="ms text-[17px]" :class="p.course_id ? 'text-ok' : 'text-text3'">{{ p.course_id ? 'task_alt' : 'school' }}</span>
          <span>Prerequisite: {{ p.text }}<template v-if="p.course_id"> — covered by “{{ p.course }}”</template></span>
        </li>
      </ul>
      <div v-if="c.review.sources?.length" class="flex flex-col gap-1">
        <span class="text-[.76em] text-text3">Official documentation this course follows (links, not fetched by Aureon):</span>
        <a v-for="s in c.review.sources" :key="s.url" :href="s.url" target="_blank" rel="noopener noreferrer" class="truncate text-[.82em] text-accent">{{ s.title }}</a>
      </div>
    </section>

    <!-- a revision waiting for approval -->
    <section v-if="c.pending_plan && diff" class="card" aria-label="Proposed revision" data-revision>
      <h3 class="label m-0">Proposed revision</h3>
      <p class="m-0 text-[.84em]">{{ diff.kept }} lesson{{ diff.kept === 1 ? '' : 's' }} kept with all progress, {{ diff.added.length }} added, {{ diff.dropped.length }} removed.</p>
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0 text-[.82em]">
        <li v-for="id in diff.added" :key="id" class="text-ok">+ {{ titleOf(id) }}</li>
        <li v-for="id in diff.dropped" :key="id" class="text-bad">− {{ titleOf(id) }} <span class="text-text3">(your answers on it are kept)</span></li>
      </ul>
      <div class="flex justify-end gap-2">
        <button class="btn btn-quiet" @click="C.revision(false)">Reject</button>
        <button class="btn btn-primary" data-accept-revision @click="C.revision(true)">Accept revision</button>
      </div>
    </section>

    <!-- actions -->
    <div class="flex flex-wrap items-center gap-2">
      <button v-if="draft" class="btn btn-primary" :disabled="running" data-approve @click="C.approve()"><span class="ms text-[18px]">done_all</span>Approve the syllabus</button>
      <button v-if="toPublish" class="btn btn-primary" :disabled="running || !!C.validating" data-publish @click="C.publish()"><span class="ms text-[18px]">publish</span>Publish {{ toPublish }} checked lesson{{ toPublish === 1 ? '' : 's' }}</button>
      <button v-if="failed.length && !running" class="btn btn-quiet" @click="C.retry(failed.slice(0, 10))"><span class="ms text-[18px]">refresh</span>Write failed lessons again</button>
      <button class="btn btn-quiet" :aria-pressed="editing" @click="editing = !editing"><span class="ms text-[18px]">edit</span>{{ editing ? 'Done editing' : 'Edit syllabus' }}</button>
      <button class="btn btn-quiet" :disabled="running" @click="showRevise = !showRevise"><span class="ms text-[18px]">auto_fix_high</span>Ask for changes</button>
      <span class="flex-1" />
      <button class="btn btn-quiet" @click="C.archive(!c.archived_at)">{{ c.archived_at ? 'Restore' : 'Archive' }}</button>
    </div>
    <p v-if="draft" class="m-0 text-[.8em] text-text3">Approving writes the first module now ({{ c.plan.modules[0]?.lessons.length }} lessons, one AI call each). Later modules are written when you ask.</p>
    <div v-if="showRevise" class="flex flex-col gap-2">
      <textarea v-model="reviseText" class="field min-h-[70px]" maxlength="2000" placeholder="e.g. Make it more advanced, add a module on async iterators, drop the basics" />
      <div class="flex justify-end gap-2">
        <button class="btn btn-quiet" @click="showRevise = false">Cancel</button>
        <button class="btn btn-primary" :disabled="reviseText.trim().length < 3" @click="sendRevise">Propose a revision</button>
      </div>
    </div>
    <div v-if="editing" class="flex flex-wrap items-center gap-2 text-[.86em]">
      <span class="text-text2">Level</span>
      <div class="w-[180px]"><MenuSelect :model-value="c.level" :options="LEVELS" label="Course level" @update:model-value="(v) => v && C.edit({ level: v as CourseLevel })" /></div>
    </div>

    <!-- syllabus -->
    <ol class="m-0 flex list-none flex-col gap-3 p-0" aria-label="Syllabus" data-syllabus>
      <li v-for="(m, mi) in c.plan.modules" :key="m.key" class="card" :data-module="m.key">
        <div class="flex items-center gap-2">
          <span class="min-w-0 flex-1">
            <span class="text-[.72em] text-text3">Module {{ mi + 1 }}{{ m.kind === 'practice' ? ' · Practice' : '' }}</span>
            <h3 class="m-0 text-[.95em] font-[650]">{{ m.title }}</h3>
          </span>
          <template v-if="editing">
            <button class="icon-btn" :disabled="mi === 0" aria-label="Move module up" @click="move(mi, -1)"><span class="ms text-[18px]">arrow_upward</span></button>
            <button class="icon-btn" :disabled="mi === c.plan.modules.length - 1" aria-label="Move module down" @click="move(mi, 1)"><span class="ms text-[18px]">arrow_downward</span></button>
          </template>
          <button v-else-if="pending(m) && !running" class="btn btn-quiet" :data-generate="m.key" @click="C.generate(m.key)">Write these lessons</button>
        </div>
        <ol class="m-0 flex list-none flex-col p-0">
          <li v-for="(x, li) in lessonsOf(m)" :key="x.concept_id" class="lesson" :data-lesson="x.title">
            <button class="flex min-w-0 flex-1 items-start gap-2 border-0 bg-transparent p-0 text-left text-inherit" :disabled="!x.r?.published" :class="x.r?.published ? 'cursor-pointer' : 'cursor-default'" @click="study(x.r)">
              <span class="ms mt-[1px] text-[18px]" :class="state(x.r).cls">{{ state(x.r).i }}</span>
              <span class="flex min-w-0 flex-col">
                <span class="text-[.88em] font-[600]">{{ x.title }}</span>
                <span class="text-[.74em] text-text3">
                  <span data-lesson-state>{{ state(x.r).t }}</span><template v-if="x.r?.progress"> · {{ LEVEL_TEXT[x.r.progress.level] }} ({{ x.r.progress.evidence }} answer{{ x.r.progress.evidence === 1 ? '' : 's' }})</template>
                  <template v-if="x.r?.error"> · {{ x.r.error }}</template>
                </span>
              </span>
            </button>
            <template v-if="editing">
              <button class="icon-btn" :disabled="li === 0" aria-label="Move lesson up" @click="moveLesson(m, li, -1)"><span class="ms text-[17px]">arrow_upward</span></button>
              <button class="icon-btn" :disabled="li === m.lessons.length - 1" aria-label="Move lesson down" @click="moveLesson(m, li, 1)"><span class="ms text-[17px]">arrow_downward</span></button>
              <button class="icon-btn" aria-label="Remove this lesson" @click="C.edit({ remove: [x.concept_id] })"><span class="ms text-[17px]">remove_circle</span></button>
            </template>
          </li>
        </ol>
        <div v-if="editing" class="flex gap-2">
          <input v-model="newLesson[m.key]" class="field" maxlength="120" :placeholder="`Add a lesson to ${m.title}`" @keydown.enter="addLesson(m)" />
          <button class="btn btn-quiet flex-none" @click="addLesson(m)">Add</button>
        </div>
      </li>
    </ol>
    <div v-if="editing" class="card">
      <h3 class="label m-0">Add a practice module</h3>
      <textarea v-model="practice" class="field min-h-[60px]" placeholder="Practice topics, separated by commas" />
      <div class="flex justify-end"><button class="btn btn-quiet" :disabled="!practice.trim()" @click="addPractice">Add module</button></div>
    </div>
    <p class="m-0 text-[.74em] text-text3">Levels per lesson come from your recorded answers on Aureon{{ L.hasEvidence ? '' : ' (none yet)' }}. Lessons keep their concept ids through edits and revisions, so progress is never lost.</p>
  </ScrollArea>
</template>

<style scoped>
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.lesson {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 0;
  border-top: 1px solid color-mix(in srgb, var(--sep) 60%, transparent);
}
.lesson:first-child {
  border-top: 0;
}
</style>
