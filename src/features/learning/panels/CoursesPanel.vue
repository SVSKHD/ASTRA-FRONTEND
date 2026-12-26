<script setup lang="ts">
/**
 * Courses. Four views:
 * - My courses: what you study, with measured progress (from recorded answers) and how much of
 *   each course can really be studied.
 * - Available: prebuilt courses whose lessons were checked and whose code was executed when they
 *   were built. Starting one adds it to your courses at once, without AI.
 * - Paths: your ordered sequences of courses.
 * - Explore: every technology of the catalogue; one with a prebuilt course offers it, any other
 *   can be requested (a course is then designed for you, and you approve it).
 * Opening a course shows its roadmap; opening a lesson shows the lesson workspace.
 */
import { computed, defineAsyncComponent, onActivated, onMounted, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { useCourses } from '../courses/store'
import TechMark from '../courses/TechMark.vue'
import JobProgress from '../courses/JobProgress.vue'
import type { CourseSummary, Pack, Tech } from '../courses/types'

const CourseView = defineAsyncComponent(() => import('../courses/CourseView.vue'))
const LessonPlayer = defineAsyncComponent(() => import('../courses/LessonPlayer.vue'))

type View = 'mine' | 'available' | 'paths' | 'explore'
const ui = useUi()
const C = useCourses()
const view = ref<View>('available')
const query = ref('')
const cat = ref('all')
const showArchived = ref(false)
const pathTitle = ref('')
const pathPick = ref<string[]>([])
const makingPath = ref(false)
let chosen = false
onMounted(async () => {
  await C.load()
  // open on your courses once you have some, else on what you can start right away
  if (!chosen && C.list.length) view.value = 'mine'
})
onActivated(() => C.loaded && void C.reloadList())
watch(view, () => (chosen = true))

const VIEWS = computed(() => [
  { k: 'mine' as const, l: C.list.length ? `My courses (${C.list.length})` : 'My courses' },
  { k: 'available' as const, l: C.packs.length ? `Available (${C.packs.length})` : 'Available' },
  { k: 'paths' as const, l: 'Paths' },
  { k: 'explore' as const, l: 'Explore' },
])
const LEVEL: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }
const catName = (k: string) => C.catalog?.categories[k] ?? k
const q = computed(() => query.value.trim().toLowerCase())
const match = (...xs: (string | undefined)[]) => !q.value || xs.some((x) => x?.toLowerCase().includes(q.value))

/** the order courses are offered in: the most asked-for first */
const ORDER = ['javascript', 'typescript', 'python', 'go', 'react', 'vue', 'nodejs', 'sql', 'docker', 'jenkins', 'system-design', 'ai-engineering']
const rank = (t: string) => (ORDER.indexOf(t) + 1 || 99)
const packs = computed(() => [...C.packs].sort((a, b) => rank(a.technology) - rank(b.technology)).filter((p) => (cat.value === 'all' || p.category === cat.value) && match(p.title, p.technology_name, p.summary)))
const packCats = computed(() => [...new Set(C.packs.map((p) => p.category))])
const packFor = computed(() => new Map(C.packs.map((p) => [p.technology, p])))
const techs = computed(() => (C.catalog?.technologies ?? []).filter((t) => (cat.value === 'all' || t.category === cat.value) && match(t.name, t.id)))
const grouped = computed(() => {
  const by = new Map<string, Tech[]>()
  for (const t of techs.value) by.set(t.category, [...(by.get(t.category) ?? []), t])
  return [...by.entries()].map(([k, list]) => ({ k, label: catName(k), list }))
})
const mine = computed(() => C.list.filter((c) => match(c.title, c.technology_name)))
const filterCats = computed(() => (view.value === 'available' ? packCats.value : Object.keys(C.catalog?.categories ?? {})))
watch(view, () => (cat.value = 'all'))

function readiness(c: CourseSummary): { text: string; tone: 'ok' | 'part' | 'none' } {
  const a = c.availability
  if (c.status === 'draft') return { text: 'Syllabus waiting for your approval', tone: 'none' }
  if (!a.published) return { text: a.failed ? `${a.failed} lesson${a.failed === 1 ? '' : 's'} failed the checks` : 'Lessons are being prepared', tone: 'none' }
  if (a.state === 'full') return { text: `All ${a.lessons} lessons ready`, tone: 'ok' }
  return { text: `${a.published} of ${a.lessons} lessons ready`, tone: 'part' }
}
const progressOf = (c: CourseSummary) => (c.progress && c.progress.lessons ? { done: c.progress.practised, of: c.progress.lessons } : null)
function progressText(c: CourseSummary) {
  const p = c.progress
  if (!p || !p.lessons) return ''
  if (!p.practised) return 'Not started'
  return `${p.practised} of ${p.lessons} practised${p.mastered ? `, ${p.mastered} mastered` : ''}`
}
function runsText(p: Pack) {
  if (p.runs_here) return 'Your code runs and is graded here'
  if (p.executed) return `Answers checked here; ${p.technology_name} code is shown as verified examples`
  return 'Concept and syntax exercises'
}
async function start(p: Pack) {
  await C.enroll(p)
}
function create(t?: Tech) {
  ui.open('learnCreateCourse', t ? { text: `Teach me ${t.name}` } : query.value ? { text: `Teach me ${query.value}` } : {})
}
async function toggleArchived() {
  showArchived.value = !showArchived.value
  if (showArchived.value) await C.loadArchived()
}
async function savePath() {
  if (!pathTitle.value.trim() || !pathPick.value.length) return
  if (await C.savePath(pathTitle.value.trim(), pathPick.value)) {
    makingPath.value = false
    pathTitle.value = ''
    pathPick.value = []
  }
}
const togglePick = (id: string) => (pathPick.value = pathPick.value.includes(id) ? pathPick.value.filter((x) => x !== id) : [...pathPick.value, id])
/** a syllabus being designed (no course yet), or a failed attempt */
const planJob = computed(() => (C.job && !C.course && C.job.kind === 'plan' && C.job.status !== 'needs_approval' ? C.job : null))
const courseTitle = (id: string) => C.list.find((c) => c.id === id)?.title ?? 'A course no longer in your list'
</script>

<template>
  <LessonPlayer v-if="C.course && C.lesson" />
  <CourseView v-else-if="C.course" />
  <ScrollArea v-else content-class="lib" data-courses>
    <header class="top">
      <div class="min-w-0 flex-1">
        <h2 class="m-0 text-[1.15em] font-[700] tracking-[-0.01em]">Courses</h2>
        <p class="m-0 mt-0.5 text-[.84em] text-text2">Start a ready course now, or have one designed for anything you want to learn.</p>
      </div>
      <button class="btn btn-primary" data-create-course @click="create()"><span class="ms text-[18px]">auto_awesome</span>Create a course</button>
    </header>

    <div class="bar">
      <div class="min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]"><SegmentedControl v-model="view" :options="VIEWS" label="Course views" small /></div>
      <input v-if="view !== 'paths'" v-model="query" class="field search" type="search" :placeholder="view === 'explore' ? 'Search 100+ technologies' : 'Search courses'" aria-label="Search" data-course-search />
    </div>
    <div v-if="view === 'available' || view === 'explore'" v-roving class="cats" role="tablist" aria-label="Categories">
      <button class="chip flex-none" role="tab" :aria-selected="cat === 'all'" :aria-pressed="cat === 'all'" @click="cat = 'all'">All</button>
      <button v-for="k in filterCats" :key="k" class="chip flex-none" role="tab" :aria-selected="cat === k" :aria-pressed="cat === k" @click="cat = k">{{ catName(k) }}</button>
    </div>

    <div v-if="planJob" class="card" data-plan-job><JobProgress :job="planJob" :size="56" /></div>

    <p v-if="C.error" role="alert" class="m-0 flex flex-wrap items-center gap-2 text-[.86em] text-bad">{{ C.error }}<button class="btn btn-quiet" @click="C.load(true)">Try again</button></p>
    <div v-if="!C.loaded && !C.error" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading courses">
      <div v-for="i in 6" :key="i" class="card skeleton" />
    </div>

    <!-- My courses -->
    <section v-else-if="view === 'mine'" aria-label="My courses" class="flex flex-col gap-3">
      <div v-if="!C.list.length" class="empty">
        <span class="ms text-[34px] text-text3">school</span>
        <p class="m-0 font-[650]">No courses yet</p>
        <p class="m-0 text-[.86em] text-text2">Start one of the {{ C.packs.length }} ready courses, or create one for any technology.</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button class="btn btn-primary" @click="view = 'available'">See ready courses</button>
          <button class="btn btn-quiet" @click="create()">Create a course</button>
        </div>
      </div>
      <ul v-else class="grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        <li v-for="c in mine" :key="c.id">
          <button class="card mine" :data-course="c.title" @click="C.open(c.id)">
            <span class="flex items-start gap-3">
              <TechMark :id="c.technology" :name="c.technology_name" :size="52" :progress="progressOf(c)" />
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="title">{{ c.title }}</span>
                <span class="text-[.78em] text-text3">{{ c.technology_name }}, {{ LEVEL[c.level]?.toLowerCase() }}{{ c.source === 'pack' ? '' : ', made for you' }}</span>
              </span>
            </span>
            <span class="flex items-center justify-between gap-2 text-[.8em]">
              <span class="state" :class="readiness(c).tone" data-avail>{{ readiness(c).text }}</span>
              <span class="text-text3">{{ progressText(c) }}</span>
            </span>
            <span v-if="c.availability.lessons" class="meter" role="img" :aria-label="`${c.availability.published} of ${c.availability.lessons} lessons ready`">
              <i :style="{ width: (100 * c.availability.published) / c.availability.lessons + '%' }" />
            </span>
          </button>
        </li>
      </ul>
      <div class="flex justify-end"><button class="chip" :aria-pressed="showArchived" @click="toggleArchived">{{ showArchived ? 'Hide archived' : 'Show archived' }}</button></div>
      <ul v-if="showArchived" class="m-0 flex list-none flex-col gap-1 p-0" aria-label="Archived courses">
        <li v-if="!C.archived.length" class="text-[.82em] text-text3">No archived courses.</li>
        <li v-for="c in C.archived" :key="c.id" class="flex items-center gap-2 text-[.86em]">
          <span class="min-w-0 flex-1 truncate">{{ c.title }}</span>
          <button class="btn btn-quiet" @click="C.archive(false, c.id)">Restore</button>
        </li>
      </ul>
    </section>

    <!-- Available: prebuilt, checked -->
    <section v-else-if="view === 'available'" aria-label="Available courses" class="flex flex-col gap-3">
      <p v-if="!C.packs.length" class="empty m-0">No prebuilt courses on this server yet. You can still create one.</p>
      <p v-else-if="!packs.length" class="empty m-0">No ready course matches. <button class="chip" @click="create()">Create “{{ query }}”</button></p>
      <ul v-else class="grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        <li v-for="p in packs" :key="p.id" class="card pack" :data-pack="p.id">
          <span class="flex items-start gap-3">
            <TechMark :id="p.technology" :name="p.technology_name" :size="52" />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="title">{{ p.title }}</span>
              <span class="text-[.78em] text-text3">{{ LEVEL[p.level] }}, {{ p.lessons }} lessons, {{ p.exercises }} exercises</span>
            </span>
          </span>
          <p class="m-0 line-clamp-3 text-[.84em] text-text2">{{ p.summary }}</p>
          <span class="flex items-center gap-1.5 text-[.76em] text-text3"><span class="ms text-[15px]" :class="p.runs_here ? 'text-ok' : ''">{{ p.runs_here ? 'play_circle' : 'fact_check' }}</span>{{ runsText(p) }}</span>
          <span v-if="p.prerequisites.length" class="text-[.74em] text-text3">Before this: {{ p.prerequisites.join(', ') }}</span>
          <span class="mt-auto flex items-center gap-2 pt-1">
            <button v-if="p.course_id" class="btn btn-primary" @click="C.open(p.course_id)">Continue</button>
            <button v-else class="btn btn-primary" :disabled="!!C.enrolling" :data-start="p.id" @click="start(p)">{{ C.enrolling === p.id ? 'Starting…' : 'Start course' }}</button>
            <span v-if="p.update" class="text-[.74em] text-accent">Version {{ p.update }} available</span>
          </span>
        </li>
      </ul>
    </section>

    <!-- Paths -->
    <section v-else-if="view === 'paths'" aria-label="Learning paths" class="flex flex-col gap-3">
      <div v-if="!C.paths.length && !makingPath" class="empty">
        <span class="ms text-[34px] text-text3">route</span>
        <p class="m-0 font-[650]">Chain courses into a path</p>
        <p class="m-0 text-[.86em] text-text2">{{ C.list.length > 1 ? 'Pick your courses in the order to take them.' : 'Add at least two courses first.' }}</p>
        <button v-if="C.list.length > 1" class="btn btn-primary" @click="makingPath = true">New path</button>
      </div>
      <ul v-if="C.paths.length" class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="p in C.paths" :key="p.id" class="card flex-row flex-wrap items-center">
          <span class="font-[650]">{{ p.title }}</span>
          <ol class="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-1 p-0 text-[.8em]">
            <li v-for="(id, i) in p.course_ids" :key="id"><button class="chip" @click="C.open(id)">{{ i + 1 }}. {{ courseTitle(id) }}</button></li>
          </ol>
          <button class="icon-btn" aria-label="Delete this path" @click="C.removePath(p.id)"><span class="ms text-[18px]">delete</span></button>
        </li>
      </ul>
      <button v-if="C.paths.length && !makingPath && C.list.length > 1" class="btn btn-quiet self-start" @click="makingPath = true">New path</button>
      <div v-if="makingPath" class="card">
        <input v-model="pathTitle" class="field" placeholder="Path name, e.g. Full-stack JavaScript" maxlength="120" />
        <span class="text-[.78em] text-text3">Pick courses in the order to take them:</span>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="c in C.list" :key="c.id" class="chip" :aria-pressed="pathPick.includes(c.id)" @click="togglePick(c.id)">
            <span v-if="pathPick.includes(c.id)" class="tabular-nums">{{ pathPick.indexOf(c.id) + 1 }}.</span>{{ c.title }}
          </button>
        </div>
        <div class="flex justify-end gap-2">
          <button class="btn btn-quiet" @click="makingPath = false">Cancel</button>
          <button class="btn btn-primary" :disabled="!pathTitle.trim() || !pathPick.length" @click="savePath">Save path</button>
        </div>
      </div>
    </section>

    <!-- Explore: the whole catalogue -->
    <section v-else aria-label="Explore technologies" class="flex flex-col gap-3">
      <div v-for="g in grouped" :key="g.k" class="flex flex-col gap-2">
        <h3 v-if="cat === 'all'" class="m-0 mt-1 text-[.86em] font-[650] text-text2">{{ g.label }}</h3>
        <ul class="grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="t in g.list" :key="t.id" class="tech">
            <TechMark :id="t.id" :name="t.name" :size="34" />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-[.88em] font-[600]">{{ t.name }}</span>
              <span class="truncate text-[.72em] text-text3">{{ packFor.get(t.id) ? 'Ready course available' : C.catalog?.courses[t.id]?.length ? `${C.catalog.courses[t.id].length} of your courses` : 'Create on request' }}</span>
            </span>
            <button v-if="packFor.get(t.id)" class="btn btn-quiet flex-none" @click="packFor.get(t.id)!.course_id ? C.open(packFor.get(t.id)!.course_id!) : start(packFor.get(t.id)!)">{{ packFor.get(t.id)!.course_id ? 'Continue' : 'Start' }}</button>
            <button v-else class="btn btn-quiet flex-none" :aria-label="`Create a ${t.name} course`" @click="create(t)">Create</button>
          </li>
        </ul>
      </div>
      <p v-if="C.catalog && !techs.length" class="empty m-0">Not listed? <button class="chip" @click="create()">Create a {{ query }} course</button></p>
    </section>
  </ScrollArea>
</template>

<style scoped>
:deep(.lib) {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 12px 48px;
  max-width: 1180px;
  margin: 0 auto;
  width: 100%;
}
@media (min-width: 768px) {
  :deep(.lib) {
    padding: 18px 18px 56px;
  }
}
.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}
.search {
  flex: 1 1 200px;
  max-width: 320px;
  margin-left: auto;
}
.cats {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: none;
}
.card {
  display: flex;
  height: 100%;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 62%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  backdrop-filter: blur(14px) saturate(1.2);
  text-align: left;
  color: inherit;
  font: inherit;
}
button.card {
  width: 100%;
  cursor: pointer;
  transition:
    background-color 160ms,
    border-color 160ms,
    transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
}
button.card:hover {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--sep));
  background: color-mix(in srgb, var(--fill) 80%, transparent);
}
button.card:active {
  transform: scale(0.985);
}
.title {
  font-weight: 680;
  line-height: 1.25;
  text-wrap: balance;
}
.state {
  font-weight: 600;
}
.state.ok {
  color: var(--ok);
}
.state.part {
  color: var(--accent);
}
.state.none {
  color: var(--text2);
}
.meter {
  display: block;
  height: 4px;
  overflow: hidden;
  border-radius: 99px;
  background: color-mix(in srgb, var(--text) 9%, transparent);
}
.meter i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
}
.tech {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r3);
  background: color-mix(in srgb, var(--fill) 45%, transparent);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 36px 16px;
  text-align: center;
  font-size: 0.92em;
  color: var(--text2);
  border: 1px dashed var(--sep);
  border-radius: var(--r2);
}
.skeleton {
  height: 150px;
  animation: pulse 1.4s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.55;
  }
}
@media (prefers-reduced-motion: reduce) {
  button.card,
  .skeleton {
    transition: none;
    animation: none;
  }
}
</style>
