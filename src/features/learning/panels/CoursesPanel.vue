<script setup lang="ts">
/**
 * Courses: your courses (with how much of each can really be studied), learning paths, a job
 * that is building something, and the catalogue of technologies by category. The catalogue is a
 * taxonomy, not content: a technology is studiable only through a course you created and
 * published. Opening a course shows its syllabus; opening a lesson shows the lesson player.
 */
import { computed, defineAsyncComponent, onActivated, onMounted, ref } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useCourses } from '../courses/store'
import JobProgress from '../courses/JobProgress.vue'
import type { CourseSummary, Tech } from '../courses/types'

const CourseView = defineAsyncComponent(() => import('../courses/CourseView.vue'))
const LessonPlayer = defineAsyncComponent(() => import('../courses/LessonPlayer.vue'))

const ui = useUi()
const C = useCourses()
const query = ref('')
const cat = ref<string>('all')
const showArchived = ref(false)
const pathTitle = ref('')
const pathPick = ref<string[]>([])
const makingPath = ref(false)
onMounted(() => void C.load())
onActivated(() => C.loaded && void C.reloadList())

const AVAIL: Record<CourseSummary['availability']['state'], string> = { full: 'All lessons ready', partial: 'Partly ready', none: 'Nothing to study yet' }
const STATUS: Record<CourseSummary['status'], string> = { draft: 'Syllabus waiting for your approval', building: 'Being written', published: 'Published', archived: 'Archived' }
const availText = (c: CourseSummary) => {
  const a = c.availability
  if (c.status === 'draft') return STATUS.draft
  if (!a.published) return a.failed ? `${a.failed} lesson${a.failed === 1 ? '' : 's'} failed the checks` : AVAIL.none
  return a.state === 'full' ? `${AVAIL.full} · ${a.lessons} lessons` : `${a.published} of ${a.lessons} lessons ready`
}
const cats = computed(() => Object.entries(C.catalog?.categories ?? {}).map(([k, l]) => ({ k, l })))
const techs = computed(() => {
  const q = query.value.trim().toLowerCase()
  return (C.catalog?.technologies ?? []).filter((t) => (cat.value === 'all' || t.category === cat.value) && (!q || t.name.toLowerCase().includes(q) || t.id.includes(q)))
})
const grouped = computed(() => {
  const by = new Map<string, Tech[]>()
  for (const t of techs.value) by.set(t.category, [...(by.get(t.category) ?? []), t])
  return [...by.entries()].map(([k, list]) => ({ k, label: C.catalog?.categories[k] ?? k, list }))
})
const planJob = computed(() => (C.job && !C.course && (C.job.kind === 'plan' || C.job.status === 'running') ? C.job : null))
const courseTitle = (id: string) => C.list.find((c) => c.id === id)?.title ?? 'A course no longer in your list'

function create(t?: Tech) {
  ui.open('learnCreateCourse', t ? { text: `Teach me ${t.name}` } : {})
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
function togglePick(id: string) {
  pathPick.value = pathPick.value.includes(id) ? pathPick.value.filter((x) => x !== id) : [...pathPick.value, id]
}
</script>

<template>
  <LessonPlayer v-if="C.course && C.lesson" />
  <CourseView v-else-if="C.course" />
  <ScrollArea v-else content-class="flex flex-col gap-4 p-3 pb-12 md:p-4" data-courses>
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex min-w-0 flex-1 flex-col">
        <h2 class="m-0 text-[1.05em] font-[680]">Courses</h2>
        <span class="text-[.8em] text-text3">Any technology, at your level. Each course is designed for you, checked, and approved by you before you study it.</span>
      </div>
      <button class="btn btn-primary" data-create-course @click="create()"><span class="ms text-[18px]">add</span>Create course</button>
    </div>

    <p v-if="C.error" role="alert" class="m-0 flex flex-wrap items-center gap-2 text-[.86em] text-bad">{{ C.error }}<button class="btn btn-quiet" @click="C.load(true)">Retry</button></p>
    <JobProgress v-if="planJob" :job="planJob" />

    <section class="flex flex-col gap-2" aria-label="Your courses">
      <div class="flex items-center justify-between">
        <h3 class="label m-0">Your courses</h3>
        <button class="chip" :aria-pressed="showArchived" @click="toggleArchived">{{ showArchived ? 'Hide archived' : 'Archived' }}</button>
      </div>
      <p v-if="C.loaded && !C.list.length" class="m-0 rounded-r2 border border-dashed border-sep px-4 py-6 text-center text-[.86em] text-text3">
        No courses yet. Create one for anything you want to learn — by text, or by voice here or in the Mentor.
      </p>
      <ul v-else class="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 xl:grid-cols-3">
        <li v-for="c in C.list" :key="c.id">
          <button class="course" :data-course="c.title" @click="C.open(c.id)">
            <span class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate font-[650]">{{ c.title }}</span>
              <span class="chip pointer-events-none !min-h-0 !py-0.5 text-[.72em] capitalize">{{ c.level }}</span>
            </span>
            <span class="text-[.76em] text-text3">{{ c.technology_name }} · {{ C.catalog?.categories[c.category] ?? c.category }}</span>
            <span class="flex items-center gap-1.5 text-[.8em]" :class="c.availability.state === 'full' ? 'text-ok' : c.availability.state === 'partial' ? 'text-accent' : 'text-text2'">
              <span class="ms text-[16px]">{{ c.availability.state === 'full' ? 'check_circle' : c.availability.state === 'partial' ? 'timelapse' : c.status === 'draft' ? 'rate_review' : 'hourglass_empty' }}</span>
              <span data-avail>{{ availText(c) }}</span>
            </span>
            <span v-if="c.run === 'none' && c.language !== 'none'" class="text-[.72em] text-text3">{{ c.language }} code can’t run here yet: worked examples, checked questions</span>
            <div v-if="c.availability.lessons" class="bar" role="img" :aria-label="`${c.availability.published} of ${c.availability.lessons} lessons published`"><i :style="{ width: (100 * c.availability.published) / c.availability.lessons + '%' }" /></div>
          </button>
        </li>
      </ul>
      <ul v-if="showArchived" class="m-0 flex list-none flex-col gap-1 p-0" aria-label="Archived courses">
        <li v-if="!C.archived.length" class="text-[.82em] text-text3">No archived courses.</li>
        <li v-for="c in C.archived" :key="c.id" class="flex items-center gap-2 text-[.86em]">
          <span class="min-w-0 flex-1 truncate">{{ c.title }}</span>
          <button class="btn btn-quiet" @click="C.archive(false, c.id)">Restore</button>
        </li>
      </ul>
    </section>

    <section v-if="C.list.length > 1 || C.paths.length" class="flex flex-col gap-2" aria-label="Learning paths">
      <div class="flex items-center justify-between">
        <h3 class="label m-0">Learning paths</h3>
        <button v-if="!makingPath && C.list.length > 1" class="chip" @click="makingPath = true">New path</button>
      </div>
      <ul v-if="C.paths.length" class="m-0 flex list-none flex-col gap-1.5 p-0">
        <li v-for="p in C.paths" :key="p.id" class="flex flex-wrap items-center gap-2 rounded-r2 border border-sep px-3 py-2">
          <span class="font-[620]">{{ p.title }}</span>
          <ol class="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-1 p-0 text-[.8em]">
            <li v-for="(id, i) in p.course_ids" :key="id"><button class="chip" @click="C.open(id)">{{ i + 1 }}. {{ courseTitle(id) }}</button></li>
          </ol>
          <button class="icon-btn" aria-label="Delete this path" @click="C.removePath(p.id)"><span class="ms text-[18px]">delete</span></button>
        </li>
      </ul>
      <div v-if="makingPath" class="flex flex-col gap-2 rounded-r2 border border-sep p-3">
        <input v-model="pathTitle" class="field" placeholder="Path name, e.g. Frontend engineer" maxlength="120" />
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

    <section class="flex flex-col gap-2" aria-label="Catalogue">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="label m-0 flex-1">Catalogue</h3>
        <input v-model="query" class="field !w-[min(260px,100%)]" type="search" placeholder="Search technologies" aria-label="Search technologies" />
      </div>
      <div v-roving class="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Categories">
        <button class="chip flex-none" role="tab" :aria-selected="cat === 'all'" :aria-pressed="cat === 'all'" @click="cat = 'all'">All</button>
        <button v-for="c in cats" :key="c.k" class="chip flex-none" role="tab" :aria-selected="cat === c.k" :aria-pressed="cat === c.k" @click="cat = c.k">{{ c.l }}</button>
      </div>
      <p class="m-0 text-[.76em] text-text3">Every technology can be learned at beginner, intermediate, advanced or expert level. A course is created when you ask for one; nothing here is pre-written.</p>
      <div v-for="g in grouped" :key="g.k" class="flex flex-col gap-1.5">
        <h4 v-if="cat === 'all'" class="m-0 mt-1 text-[.84em] font-[650] text-text2">{{ g.label }}</h4>
        <ul class="grid list-none grid-cols-1 gap-1.5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="t in g.list" :key="t.id" class="tech">
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-[.88em] font-[600]">{{ t.name }}</span>
              <span class="truncate text-[.72em] text-text3">
                <template v-if="C.catalog?.courses[t.id]?.length">{{ C.catalog.courses[t.id].length }} course{{ C.catalog.courses[t.id].length === 1 ? '' : 's' }} of yours</template>
                <template v-else>No course yet</template>
                · {{ t.run === 'javascript' ? 'code runs here' : 'code not run here' }}
              </span>
            </span>
            <button class="btn btn-quiet flex-none" :aria-label="`Create a ${t.name} course`" @click="create(t)">Create</button>
          </li>
        </ul>
      </div>
      <p v-if="C.catalog && !techs.length" class="m-0 py-4 text-center text-[.84em] text-text3">
        Not in the catalogue? Ask for it anyway: <button class="chip" @click="ui.open('learnCreateCourse', { text: `Teach me ${query}` })">Create a {{ query }} course</button>
      </p>
    </section>
  </ScrollArea>
</template>

<style scoped>
.course {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  text-align: left;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition:
    background-color 160ms,
    transform 120ms;
}
.course:hover {
  background: var(--hover);
}
.course:active {
  transform: scale(0.99);
}
.bar {
  height: 4px;
  overflow: hidden;
  border-radius: 99px;
  background: color-mix(in srgb, var(--text) 9%, transparent);
}
.bar i {
  display: block;
  height: 100%;
  background: var(--accent);
}
.tech {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r3);
}
@media (prefers-reduced-motion: reduce) {
  .course {
    transition: none;
  }
}
</style>
