<script setup lang="ts">
/**
 * One course as a roadmap: modules in order, each lesson with its real state (ready to study,
 * being written, checking its code, failed, planned) and your measured level from recorded
 * answers. Building activity stays out of the reading area: a one-line status bar (orb, what is
 * happening, Stop) opens the full job timeline in a dialog. A custom course shows what Aureon
 * found before approval and can be edited or revised (a diff to accept or reject; concept ids,
 * and with them your progress, are kept). A prebuilt course offers its newer version.
 */
import { computed, ref } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import { useUi } from '@/stores/ui'
import { orbState } from '../activity'
import { useLearning } from '../store'
import { useCourses } from './store'
import TechMark from './TechMark.vue'
import type { CourseLevel, LessonRow, LessonStatus, PlanModule } from './types'

const ui = useUi()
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
const pack = computed(() => c.value.source === 'pack')
const planned = computed(() => c.value.plan.modules.reduce((n, m) => n + m.lessons.length, 0))
const lessonsOf = (m: PlanModule) => m.lessons.map((x) => ({ ...x, r: row(x.concept_id) }))
const pending = (m: PlanModule) => !pack.value && !draft.value && m.lessons.some((x) => ['planned', 'failed', undefined].includes(row(x.concept_id)?.status))
const failed = computed(() => c.value.lessons.filter((x) => x.status === 'failed').map((x) => x.concept_id))
const toPublish = computed(() => c.value.lessons.filter((x) => x.status === 'validated' && !x.published).length)
const job = computed(() => (C.job && C.job.course_id === c.value.id ? C.job : null))
const running = computed(() => job.value?.status === 'running')
const practised = computed(() => c.value.lessons.filter((x) => x.published && x.progress).length)
const published = computed(() => c.value.lessons.filter((x) => x.published).length)
const moduleDone = (m: PlanModule) => {
  const ls = lessonsOf(m)
  return { ready: ls.filter((x) => x.r?.published).length, practised: ls.filter((x) => x.r?.published && x.r.progress).length, of: ls.length }
}
const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))
const LEVEL_NAME: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }

/** the status bar: one line about what is happening, never the log itself */
const status = computed(() => {
  const j = job.value
  if (C.validating) return { text: 'Running the new lessons’ code in the sandbox', tone: 'work' }
  if (j?.status === 'running') {
    const lessons = j.steps.filter((s) => s.key.startsWith('lesson:'))
    const done = lessons.filter((s) => s.status !== 'running').length
    const now = lessons.find((s) => s.status === 'running')
    const what = j.kind === 'lessons' ? `Writing lessons: ${done} of ${j.request.split(', ').length} done` : j.kind === 'revise' ? 'Revising the syllabus' : j.kind === 'more' ? 'Writing more for a lesson' : 'Designing the syllabus'
    return { text: j.cancel_requested ? 'Stopping after the part being written' : what + (now ? `, now “${now.label.replace(/^Writing “|”$/g, '')}”` : ''), tone: 'work' }
  }
  if (j?.status === 'failed') return { text: j.error === 'budget_exceeded' ? 'Stopped: the Learning AI budget is used up' : `Last run failed: ${j.error ?? 'see activity'}`, tone: 'bad' }
  if (j?.status === 'cancelled') return { text: 'Stopped by you. Lessons not reached are planned again.', tone: 'quiet' }
  if (failed.value.length) return { text: `${failed.value.length} lesson${failed.value.length === 1 ? '' : 's'} failed the checks; retry writes only what is missing`, tone: 'bad' }
  if (j?.status === 'done') {
    const ai = j.steps.filter((x) => x.ai)
    const calls = ai.reduce((n, x) => n + (x.ai?.calls ?? 1), 0)
    const toks = ai.reduce((n, x) => n + (x.ai?.input_tokens ?? 0) + (x.ai?.output_tokens ?? 0), 0)
    return { text: `Last run finished: ${calls} AI call${calls === 1 ? '' : 's'}, ${toks.toLocaleString()} tokens`, tone: 'done' }
  }
  return null
})
const provider = computed(() => job.value?.steps.find((s) => s.ai)?.ai?.provider ?? null)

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
const titleOf = (id: string) =>
  c.value.plan.modules.flatMap((m) => m.lessons).find((x) => x.concept_id === id)?.title ?? c.value.pending_plan?.modules.flatMap((m) => m.lessons).find((x) => x.concept_id === id)?.title ?? id
</script>

<template>
  <ScrollArea content-class="cv" data-course-view>
    <button class="back" @click="C.close()"><span class="ms text-[20px]">arrow_back</span>Courses</button>

    <header class="hero">
      <TechMark :id="c.technology" :name="c.technology_name" :size="ui.mobile ? 56 : 72" :progress="published ? { done: practised, of: published } : null" />
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 class="m-0 text-[1.3em] font-[720] leading-tight tracking-[-0.01em] [text-wrap:balance]">{{ c.title }}</h2>
        <span class="text-[.82em] text-text3">
          {{ c.technology_name }}, {{ LEVEL_NAME[c.level]?.toLowerCase() }}{{ pack ? `, prebuilt version ${c.pack_version}` : `, made for you (version ${c.version})` }}
        </span>
        <p class="m-0 max-w-[70ch] text-[.9em] text-text2 [text-wrap:pretty]">{{ c.objective }}</p>
      </div>
      <button v-if="!draft && C.resumeLesson" class="btn btn-primary hero-cta" data-resume @click="study(C.resumeLesson)">
        <span class="ms text-[18px]">play_arrow</span>{{ c.last_concept ? 'Continue' : 'Start' }}
      </button>
    </header>

    <div class="facts" data-course-availability>
      <span v-if="draft" class="fact">{{ planned }} lessons planned; nothing to study until you approve</span>
      <span v-else class="fact" :class="c.availability.state === 'full' ? 'ok' : ''">{{ c.availability.published }} of {{ c.availability.lessons }} lessons ready to study</span>
      <span v-if="published" class="fact">{{ practised }} practised</span>
      <span v-if="c.run !== 'none'" class="fact">{{ c.run === 'typescript' ? 'TypeScript' : 'JavaScript' }} runs and is graded here</span>
      <span v-else-if="c.language !== 'none'" class="fact">{{ c.language }} code is shown as {{ pack ? 'verified' : 'worked' }} examples; answers are checked here</span>
      <span v-if="c.availability.failed" class="fact bad">{{ c.availability.failed }} failed the checks</span>
    </div>

    <!-- one line about building; the log lives in the activity dialog -->
    <div v-if="status" class="statusbar" :class="status.tone" role="status" data-job-bar>
      <ThinkingOrb :state="status.tone === 'work' ? orbState : status.tone === 'bad' ? 'error' : status.tone === 'done' ? 'completed' : 'idle'" :size="42" :provider="provider" label="Course building" :paused="ui.tab !== 'learning'" @open="ui.open('learnCourseActivity')" />
      <span class="min-w-0 flex-1 text-[.86em]">{{ status.text }}</span>
      <button class="btn btn-quiet" data-job-activity @click="ui.open('learnCourseActivity')">Activity</button>
      <button v-if="running && !job?.cancel_requested" class="btn btn-quiet" data-job-stop @click="C.cancel()">Stop</button>
      <button v-else-if="!running && failed.length" class="btn btn-quiet" @click="C.retry(failed.slice(0, 10))">Retry failed</button>
    </div>

    <!-- what Aureon found before approval (custom courses) -->
    <section v-if="!pack && (draft || c.review.duplicates?.courses.length || c.review.prerequisites?.length)" class="panel" aria-label="Before you start">
      <h3 class="h">Before you start</h3>
      <ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-[.86em]">
        <li v-for="d in c.review.duplicates?.courses ?? []" :key="d.id" class="flex gap-2"><span class="ms text-[17px] text-warn">content_copy</span><span>Similar to your course “{{ d.title }}” ({{ d.why }}).</span></li>
        <li v-for="d in c.review.duplicates?.concepts ?? []" :key="d.concept_id" class="flex gap-2"><span class="ms text-[17px] text-text3">link</span><span>{{ titleOf(d.concept_id) }}: also in “{{ d.course }}” ({{ d.why }}).</span></li>
        <li v-if="!c.review.duplicates?.courses.length && !c.review.duplicates?.concepts.length" class="flex gap-2"><span class="ms text-[17px] text-ok">check</span><span>No similar course or repeated concept among yours.</span></li>
        <li v-for="p in c.review.prerequisites ?? []" :key="p.text" class="flex gap-2">
          <span class="ms text-[17px]" :class="p.course_id ? 'text-ok' : 'text-text3'">{{ p.course_id ? 'task_alt' : 'school' }}</span>
          <span>Prerequisite: {{ p.text }}<template v-if="p.course_id">, covered by “{{ p.course }}”</template></span>
        </li>
      </ul>
      <div v-if="c.review.sources?.length" class="flex flex-col gap-1">
        <span class="text-[.76em] text-text3">Official documentation this course follows (links; Aureon does not fetch them):</span>
        <a v-for="s in c.review.sources" :key="s.url" :href="s.url" target="_blank" rel="noopener noreferrer" class="truncate text-[.84em] text-accent">{{ s.title }}</a>
      </div>
    </section>

    <section v-if="c.pending_plan && diff" class="panel" aria-label="Proposed revision" data-revision>
      <h3 class="h">Proposed revision</h3>
      <p class="m-0 text-[.86em]">{{ diff.kept }} lesson{{ diff.kept === 1 ? '' : 's' }} kept with all progress, {{ diff.added.length }} added, {{ diff.dropped.length }} removed.</p>
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0 text-[.84em]">
        <li v-for="id in diff.added" :key="id" class="text-ok">Added: {{ titleOf(id) }}</li>
        <li v-for="id in diff.dropped" :key="id" class="text-bad">Removed: {{ titleOf(id) }} <span class="text-text3">(your answers on it are kept)</span></li>
      </ul>
      <div class="flex justify-end gap-2">
        <button class="btn btn-quiet" @click="C.revision(false)">Reject</button>
        <button class="btn btn-primary" data-accept-revision @click="C.revision(true)">Accept revision</button>
      </div>
    </section>

    <div class="actions">
      <button v-if="draft" class="btn btn-primary" :disabled="running" data-approve @click="C.approve()"><span class="ms text-[18px]">done_all</span>Approve the syllabus</button>
      <button v-if="toPublish" class="btn btn-primary" :disabled="running || !!C.validating" data-publish @click="C.publish()"><span class="ms text-[18px]">publish</span>Publish {{ toPublish }} checked lesson{{ toPublish === 1 ? '' : 's' }}</button>
      <button v-if="pack && c.pack_update" class="btn btn-primary" data-pack-update @click="C.packUpdate()"><span class="ms text-[18px]">upgrade</span>Update to version {{ c.pack_update }}</button>
      <template v-if="!pack">
        <button class="btn btn-quiet" :aria-pressed="editing" @click="editing = !editing"><span class="ms text-[18px]">edit</span>{{ editing ? 'Done editing' : 'Edit syllabus' }}</button>
        <button class="btn btn-quiet" :disabled="running" @click="showRevise = !showRevise"><span class="ms text-[18px]">auto_fix_high</span>Ask for changes</button>
      </template>
      <span class="flex-1" />
      <button class="btn btn-quiet" @click="C.archive(!c.archived_at)">{{ c.archived_at ? 'Restore' : 'Archive' }}</button>
    </div>
    <p v-if="draft" class="m-0 text-[.82em] text-text3">Approving writes the first module now ({{ c.plan.modules[0]?.lessons.length }} lessons, two short AI calls each). Later modules are written when you ask; you can study published lessons meanwhile.</p>
    <div v-if="showRevise" class="panel">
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

    <!-- the roadmap -->
    <ol class="roadmap" aria-label="Syllabus" data-syllabus>
      <li v-for="(m, mi) in c.plan.modules" :key="m.key" class="mod" :data-module="m.key">
        <span class="node" :class="{ done: moduleDone(m).of && moduleDone(m).practised === moduleDone(m).of, live: moduleDone(m).ready > 0 }" aria-hidden="true">{{ mi + 1 }}</span>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex items-center gap-2">
            <span class="min-w-0 flex-1">
              <h3 class="m-0 text-[.98em] font-[680]">{{ m.title }}</h3>
              <span class="text-[.74em] text-text3">{{ m.kind === 'practice' ? 'Practice, ' : '' }}{{ moduleDone(m).ready }} of {{ moduleDone(m).of }} ready{{ moduleDone(m).practised ? `, ${moduleDone(m).practised} practised` : '' }}</span>
            </span>
            <template v-if="editing">
              <button class="icon-btn" :disabled="mi === 0" aria-label="Move module up" @click="move(mi, -1)"><span class="ms text-[18px]">arrow_upward</span></button>
              <button class="icon-btn" :disabled="mi === c.plan.modules.length - 1" aria-label="Move module down" @click="move(mi, 1)"><span class="ms text-[18px]">arrow_downward</span></button>
            </template>
            <button v-else-if="pending(m) && !running" class="btn btn-quiet" :data-generate="m.key" @click="C.generate(m.key)">Write these lessons</button>
          </div>
          <ol class="m-0 flex list-none flex-col p-0">
            <li v-for="(x, li) in lessonsOf(m)" :key="x.concept_id" class="lesson" :class="{ open: x.r?.published }" :data-lesson="x.title">
              <button class="lrow" :disabled="!x.r?.published" @click="study(x.r)">
                <span class="ms mt-[1px] text-[19px]" :class="state(x.r).cls">{{ state(x.r).i }}</span>
                <span class="flex min-w-0 flex-col">
                  <span class="text-[.9em] font-[600]">{{ x.title }}</span>
                  <span class="text-[.75em] text-text3">
                    <span data-lesson-state>{{ state(x.r).t }}</span><template v-if="x.r?.progress">, {{ LEVEL_TEXT[x.r.progress.level] }} ({{ x.r.progress.evidence }} answer{{ x.r.progress.evidence === 1 ? '' : 's' }})</template>
                    <template v-if="x.r?.error && !x.r.published">: {{ x.r.error }}</template>
                  </span>
                </span>
                <span v-if="x.r?.published" class="ms ml-auto text-[18px] text-text3" aria-hidden="true">chevron_right</span>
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
        </div>
      </li>
    </ol>
    <div v-if="editing" class="panel">
      <h3 class="h">Add a practice module</h3>
      <textarea v-model="practice" class="field min-h-[60px]" placeholder="Practice topics, separated by commas" />
      <div class="flex justify-end"><button class="btn btn-quiet" :disabled="!practice.trim()" @click="addPractice">Add module</button></div>
    </div>
    <p class="m-0 text-[.76em] text-text3">Levels come from your recorded answers on Aureon{{ L.hasEvidence ? '' : ' (none yet)' }}. Lessons keep their concept ids through edits, revisions and updates, so progress is never lost.</p>
  </ScrollArea>
</template>

<style scoped>
:deep(.cv) {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  padding: 10px 12px 56px;
}
@media (min-width: 768px) {
  :deep(.cv) {
    padding: 14px 20px 64px;
  }
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  padding: 4px 8px 4px 4px;
  border: 0;
  border-radius: 99px;
  background: transparent;
  color: var(--text2);
  font: inherit;
  font-size: 0.86em;
  cursor: pointer;
}
.back:hover {
  background: var(--hover);
}
.hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 14px 16px;
}
.hero-cta {
  align-self: center;
}
@media (max-width: 640px) {
  .hero-cta {
    width: 100%;
    justify-content: center;
  }
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.fact {
  padding: 4px 10px;
  border: 1px solid var(--sep);
  border-radius: 99px;
  font-size: 0.76em;
  color: var(--text2);
  background: color-mix(in srgb, var(--fill) 50%, transparent);
}
.fact.ok {
  color: var(--ok);
}
.fact.bad {
  color: var(--bad);
}
.statusbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--sep));
  border-radius: var(--r2);
  background: color-mix(in oklch, var(--accent) 8%, var(--fill));
}
.statusbar.bad {
  border-color: color-mix(in srgb, var(--bad) 35%, var(--sep));
  background: color-mix(in oklch, var(--bad) 7%, var(--fill));
}
.statusbar.quiet,
.statusbar.done {
  border-color: var(--sep);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 58%, transparent);
}
.h {
  margin: 0;
  font-size: 0.9em;
  font-weight: 680;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.roadmap {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.mod {
  position: relative;
  display: flex;
  gap: 12px;
  padding: 12px 12px 12px 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 58%, transparent);
}
.node {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border: 2px solid var(--sep);
  border-radius: 99px;
  font-size: 0.8em;
  font-weight: 700;
  color: var(--text3);
  background: var(--fill);
}
.node.live {
  border-color: var(--accent);
  color: var(--accent);
}
.node.done {
  border-color: var(--ok);
  background: var(--ok);
  color: #fff;
}
.lesson {
  display: flex;
  align-items: center;
  gap: 2px;
  border-top: 1px solid color-mix(in srgb, var(--sep) 60%, transparent);
}
.lesson:first-child {
  border-top: 0;
}
.lrow {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 6px;
  border: 0;
  border-radius: var(--r3);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: default;
}
.lesson.open .lrow {
  cursor: pointer;
}
.lesson.open .lrow:hover {
  background: var(--hover);
}
</style>
