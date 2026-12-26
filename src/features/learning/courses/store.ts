/**
 * Courses: the catalogue, the person's courses, the course builder's jobs, and studying.
 *
 * Everything is on Aureon (docs/learning-api.md, "Courses"). A course is studiable only through
 * lessons that passed the checks and were published; a draft or a failed lesson is shown as what
 * it is. Building runs on Aureon as a job: while one runs, this store asks for its state once a
 * second (and only then), and each step it reports becomes part of the orb's activity entry with
 * the provider, model and tokens Aureon recorded. Generated JavaScript is then run in the sandbox
 * frame (runner.ts) and the results go back to Aureon, which decides what is valid.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { begin, finish, step, track, type ActivityEntry } from '../activity'
import { clientId, coursesApi, learningApi } from '../api'
import { useLearning } from '../store'
import type { Activity } from '../types'
import { isTs, runInSandbox, sameOutput, validationJobs, validationResults } from './runner'
import type { Catalog, Course, CourseJob, CourseLesson, CourseLevel, CourseSummary, Exercise, LearningPath, Pack, PlanEdit } from './types'

export const POLL_MS = 1000
export const runnableHere = (language: string) => ['javascript', 'js', 'typescript', 'ts'].includes(language.trim().toLowerCase())

/** Whether an exercise can be answered and checked here (others are worked examples). */
export function gradable(e: Exercise, checks: CourseLesson['checks']): boolean {
  return checks[e.id]?.status === 'passed'
}

export interface Answer {
  ok: boolean
  /** what the person sees: why it passed or failed */
  detail: string
  passed?: boolean[]
}

export const useCourses = defineStore('learningCourses', () => {
  const ui = useUi()
  const L = useLearning()
  const catalog = ref<Catalog | null>(null)
  const list = ref<CourseSummary[]>([])
  const archived = ref<CourseSummary[]>([])
  const paths = ref<LearningPath[]>([])
  const packs = ref<Pack[]>([])
  const enrolling = ref<string | null>(null)
  const course = ref<Course | null>(null)
  const lesson = ref<CourseLesson | null>(null)
  const job = ref<CourseJob | null>(null)
  const validating = ref<string | null>(null)
  const loaded = ref(false)
  const error = ref('')
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let following: string | null = null

  const busy = computed(() => job.value?.status === 'running' || !!validating.value)

  async function load(force = false) {
    if (loaded.value && !force) return
    error.value = ''
    try {
      const [c, l, p, k] = await Promise.all([coursesApi.catalog(), coursesApi.list(), coursesApi.paths(), coursesApi.packs()])
      catalog.value = c
      list.value = l
      paths.value = p
      packs.value = k
      loaded.value = true
    } catch (e) {
      error.value = (e as Error).message
    }
  }
  async function reloadList() {
    try {
      ;[list.value, packs.value] = await Promise.all([coursesApi.list(), coursesApi.packs()])
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function loadArchived() {
    try {
      archived.value = await coursesApi.list(true).then((x) => x.filter((c) => c.archived_at))
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }

  async function open(id: string) {
    try {
      course.value = await track('Open a course', 'Its syllabus and your progress per lesson (no AI)', () => coursesApi.get(id))
      lesson.value = null
      // a job of this course that is still running (e.g. after a reload) is followed again
      const jobs = await coursesApi.jobs(id)
      const live = jobs.find((j) => j.status === 'running')
      if (live) follow(live)
      else if (!job.value || job.value.course_id !== id) job.value = jobs[0] ?? null
      void validatePending()
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  function close() {
    course.value = null
    lesson.value = null
  }
  async function refreshCourse() {
    if (!course.value) return
    course.value = await coursesApi.get(course.value.id)
  }

  /* ---- jobs ---- */
  let entry: ActivityEntry | null = null
  let seen = new Set<string>()
  function follow(j: CourseJob, label = 'Building your course') {
    job.value = j
    following = j.id
    clearTimeout(pollTimer)
    if (j.status !== 'running') return void onJobEnd(j)
    if (!entry || entry.endedAt !== null) {
      entry = begin(label, { reason: j.request ? `You asked: “${j.request.slice(0, 80)}”` : 'You asked for it', ai: true })
      seen = new Set()
    }
    mirror(j)
    pollTimer = setTimeout(() => void poll(j.id), POLL_MS)
  }
  function mirror(j: CourseJob) {
    if (!entry) return
    for (const s of j.steps) {
      const key = `${s.key}:${s.status}`
      if (seen.has(key)) continue
      seen.add(key)
      step(entry, `${s.label}${s.detail ? ' — ' + s.detail : ''}`, s.status === 'running' ? (s.ai ? 'explaining' : 'processing') : undefined)
      if (s.ai) {
        entry.provider = s.ai.provider
        entry.model = s.ai.model
        const t = entry.tokens ?? { input: 0, output: 0 }
        entry.tokens = { input: (t.input ?? 0) + (s.ai.input_tokens ?? 0), output: (t.output ?? 0) + (s.ai.output_tokens ?? 0) }
      }
    }
  }
  async function poll(id: string) {
    if (following !== id) return
    try {
      const j = await coursesApi.job(id)
      if (following !== id) return
      job.value = j
      mirror(j)
      if (j.status === 'running') pollTimer = setTimeout(() => void poll(id), POLL_MS)
      else await onJobEnd(j)
    } catch (e) {
      // keep trying while the job runs; a lost connection is said, not hidden
      error.value = (e as Error).message
      pollTimer = setTimeout(() => void poll(id), POLL_MS * 3)
    }
  }
  async function onJobEnd(j: CourseJob) {
    following = null
    if (entry && entry.endedAt === null) {
      mirror(j)
      finish(entry, j.status !== 'failed', j.error ?? undefined)
    }
    entry = null
    await reloadList()
    if (j.course_id && (j.status !== 'failed' || course.value?.id === j.course_id)) {
      if (course.value?.id !== j.course_id) await open(j.course_id)
      else await refreshCourse()
    }
    if (j.kind === 'lessons') await validatePending()
    if (j.kind === 'more' && lesson.value && course.value) lesson.value = await coursesApi.lesson(course.value.id, lesson.value.id)
  }
  function stopFollowing() {
    following = null
    clearTimeout(pollTimer)
  }

  /* ---- building ---- */
  async function create(request: string, level: CourseLevel | null, voice: boolean) {
    const j = await coursesApi.plan({ request, level, client_id: clientId('course'), voice })
    course.value = null
    follow(j, 'Designing your course')
    return j
  }
  async function edit(body: PlanEdit) {
    if (!course.value) return false
    try {
      course.value = await coursesApi.edit(course.value.id, body)
      return true
    } catch (e) {
      ui.toast((e as Error).message, 'error')
      return false
    }
  }
  async function runJob(work: () => Promise<CourseJob>, label: string) {
    try {
      follow(await work(), label)
    } catch (e) {
      // lessons for this course are already being written (e.g. from another device): follow that job
      if ((e as { code?: string }).code === 'job_running' && course.value) {
        const live = (await coursesApi.jobs(course.value.id)).find((j) => j.status === 'running')
        if (live) return follow(live, label)
      }
      ui.toast((e as Error).message, 'error')
    }
  }
  async function cancel() {
    if (!job.value || job.value.status !== 'running') return
    try {
      job.value = await coursesApi.cancelJob(job.value.id)
      ui.toast('Stopping after the part being written', 'stop_circle')
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  /** a prebuilt course: added to yours (or reopened) and studiable at once */
  async function enroll(p: Pack) {
    if (enrolling.value) return
    enrolling.value = p.id
    try {
      const c = await coursesApi.enroll(p.id)
      course.value = c
      lesson.value = null
      job.value = null
      void reloadList()
      return c
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    } finally {
      enrolling.value = null
    }
  }
  async function packUpdate() {
    if (!course.value) return
    try {
      course.value = await coursesApi.packUpdate(course.value.id)
      ui.toast(`Updated to version ${course.value.pack_version}; your progress is kept`, 'check')
      void reloadList()
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  const approve = () => course.value && runJob(() => coursesApi.approve(course.value!.id), 'Writing the first module')
  const generate = (module: string) => course.value && runJob(() => coursesApi.generate(course.value!.id, { module }), 'Writing lessons')
  const retry = (concepts: string[]) => course.value && runJob(() => coursesApi.generate(course.value!.id, { concepts }), 'Writing lessons again')
  const revise = (request: string) => course.value && runJob(() => coursesApi.revise(course.value!.id, request), 'Revising the syllabus')
  const more = (ask: string) => course.value && lesson.value && runJob(() => coursesApi.more(course.value!.id, lesson.value!.id, ask), 'Writing more for this lesson')
  async function revision(accept: boolean) {
    if (!course.value) return
    try {
      course.value = await coursesApi.revision(course.value.id, accept)
      await reloadList()
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function publish() {
    if (!course.value) return
    try {
      course.value = await coursesApi.publish(course.value.id)
      await reloadList()
      ui.toast(`${course.value.availability.published} lesson${course.value.availability.published === 1 ? '' : 's'} published`, 'check')
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  async function archive(on: boolean, id = course.value?.id) {
    if (!id) return
    try {
      const c = await coursesApi.archive(id, on)
      if (course.value?.id === id) course.value = c
      await reloadList()
      if (!on) await loadArchived()
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }

  /** Runs the JavaScript of every generated lesson in the sandbox; Aureon records what passed. */
  async function validatePending() {
    const c = course.value
    if (!c || validating.value) return
    for (const row of c.lessons.filter((x) => x.status === 'generated')) {
      const ids = Object.entries(row.checks).filter(([, v]) => v.status === 'needs_run').map(([k]) => k)
      if (!ids.length) continue
      validating.value = row.id
      const e = begin(`Check “${row.title}”`, { reason: 'The lesson’s code runs in the sandbox before it can be published (no AI)', state: 'executing' })
      try {
        const full = await coursesApi.lesson(c.id, row.id)
        const exs = full.content?.exercises ?? []
        const jobs = validationJobs(exs, ids)
        step(e, `${jobs.length} run${jobs.length === 1 ? '' : 's'} in the sandbox`)
        const raw = await runInSandbox(jobs)
        step(e, 'Results sent to Aureon', 'evaluating')
        const res = await coursesApi.checks(c.id, row.id, validationResults(exs, ids, raw))
        const failed = Object.values(res.checks).filter((x) => x.status === 'failed').length
        step(e, res.status === 'validated' ? `Validated${failed ? ` (${failed} exercise${failed === 1 ? '' : 's'} left out)` : ''}` : res.error || 'Not validated')
        finish(e, res.status === 'validated', res.error ?? undefined)
      } catch (err) {
        finish(e, false, (err as Error).message)
        ui.toast((err as Error).message, 'error')
        break
      } finally {
        validating.value = null
      }
    }
    if (course.value?.id === c.id) await refreshCourse()
  }

  /* ---- studying ---- */
  async function openLesson(lid: string) {
    const c = course.value
    if (!c) return
    try {
      lesson.value = await track('Open a lesson', 'Its content and checks, from Aureon (no AI)', () => coursesApi.lesson(c.id, lid))
      void coursesApi.position(c.id, lesson.value.concept_id).then(() => (c.last_concept = lesson.value?.concept_id ?? c.last_concept), () => undefined)
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }
  /** the lesson to continue with: the last one opened, else the first published one */
  const resumeLesson = computed(() => {
    const c = course.value
    if (!c) return null
    const pub = c.lessons.filter((x) => x.published)
    return pub.find((x) => x.concept_id === c.last_concept) ?? pub.find((x) => !x.progress) ?? pub[0] ?? null
  })

  /** Checks an answer (tests in the sandbox, or an exact comparison) and records it on Aureon. */
  async function answer(e: Exercise, input: string | number, o: { mode: 'practice' | 'exam'; solutionShown?: boolean; attempt?: number }): Promise<Answer> {
    const c = course.value
    const les = lesson.value
    if (!c || !les) throw new Error('No lesson is open')
    let res: Answer
    let verified: 'tests' | 'exact' = 'exact'
    if (e.kind === 'concept_check' || e.kind === 'concept_compare') {
      const ok = input === e.correct
      res = { ok, detail: ok ? 'Correct.' : `Not quite: the answer is “${e.options[e.correct ?? 0]}”.` }
    } else if (e.kind === 'predict_output') {
      const ok = sameOutput(String(input), e.answer)
      res = { ok, detail: ok ? 'That is exactly what it prints.' : 'It prints something else (shown below).' }
    } else if (e.kind === 'fill_missing') {
      const ok = String(input).trim() === e.answer.trim()
      res = { ok, detail: ok ? 'Correct.' : `The missing piece is \`${e.answer}\`.` }
    } else {
      verified = 'tests'
      const raw = await track('Run your code', 'Your answer runs in the sandbox against the lesson’s tests (no AI)', () => runInSandbox([{ id: 'a', kind: 'tests', code: String(input), tests: e.tests, ts: isTs(e.language || c.language) }]), { state: 'executing' })
      const r = raw.a
      const passed = r?.passed ?? []
      const ok = !r?.error && passed.length > 0 && passed.every(Boolean)
      res = { ok, passed, detail: r?.error ? `It stopped with ${r.error}` : `${passed.filter(Boolean).length} of ${passed.length} tests pass.` }
    }
    const score = res.passed?.length ? res.passed.filter(Boolean).length / res.passed.length : res.ok ? 1 : 0
    await learningApi.addEvidence({
      client_id: clientId('ev'),
      concept: les.concept_id,
      pack_version: String(c.version),
      item_id: `${c.id}:${e.id}`,
      activity: e.kind as Activity,
      mode: o.mode,
      outcome: res.ok ? 'pass' : score > 0 ? 'partial' : 'fail',
      score,
      attempt: o.attempt ?? 1,
      solution_shown: !!o.solutionShown,
      verified_by: verified,
      detail: { course: c.id, lesson: les.id, ...(res.ok ? {} : { mistake: res.detail.slice(0, 200) }) },
    })
    void L.refresh()
    return res
  }
  async function cardsToMemoryLab() {
    const les = lesson.value
    if (!les?.content) return 0
    let n = 0
    for (const [i, f] of les.content.flashcards.entries()) {
      try {
        await learningApi.addCard({ client_id: `card-${les.id.replace(/-/g, '').slice(0, 20)}-${i}`, concept: les.concept_id, kind: 'concept', front: f.front, back: f.back, source: 'lesson', source_ref: les.id, on: L.todayIso() })
        n++
      } catch (e) {
        ui.toast((e as Error).message, 'error')
        break
      }
    }
    return n
  }

  /* ---- paths ---- */
  async function savePath(title: string, ids: string[], id?: string) {
    try {
      const p = await coursesApi.savePath({ title, course_ids: ids }, id)
      paths.value = [p, ...paths.value.filter((x) => x.id !== p.id)]
      return true
    } catch (e) {
      ui.toast((e as Error).message, 'error')
      return false
    }
  }
  async function removePath(id: string) {
    try {
      await coursesApi.removePath(id)
      paths.value = paths.value.filter((x) => x.id !== id)
    } catch (e) {
      ui.toast((e as Error).message, 'error')
    }
  }

  return {
    catalog, list, archived, paths, packs, enrolling, course, lesson, job, validating, loaded, error, busy, resumeLesson,
    load, reloadList, enroll, packUpdate, cancel, loadArchived, open, close, create, edit, approve, generate, retry, revise, revision, publish, archive, more,
    validatePending, openLesson, answer, cardsToMemoryLab, savePath, removePath, stopFollowing,
  }
})
