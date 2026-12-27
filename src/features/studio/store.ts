import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { idle, load, loading, type LoadState } from '@/features/observatory/contracts'
import {
  studioService,
  type StudioApproval,
  type StudioApprovalInput,
  type StudioJob,
  type StudioProject,
  type StudioProjectNew,
  type StudioProjectState,
  type StudioProjectSummary,
  type StudioUploadRole,
} from '@/services/studio'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { actionKey, errorCode, errorText, isJobOpen, isUnknownOutcome, jobKind } from './format'
import { useStudioGate } from './gate'
import { FileReadError, runUpload, type UploadTask } from './upload'

/** docs/55: every 2 s, after a minute every 10 s, not while the page is hidden */
export const POLL_MS = 2000
export const POLL_SLOW_MS = 10_000
export const POLL_FAST_FOR_MS = 60_000
/** unanswered polls in a row before the app says it lost sight of the job */
const POLL_GIVE_UP = 8

export interface TrackedJob {
  brand: string
  job: StudioJob
  /** Aureon stopped answering about it */
  lost: boolean
}
/** Text being edited: kept here so leaving the project, or a conflict, never loses it. */
export interface TextDraft {
  /** revision the edit is based on */
  base: number
  /** that revision's text: what the person did not touch follows the project */
  from: { title: string; caption: string }
  title: string
  caption: string
}
export interface UploadState extends UploadTask {
  key: string
  state: 'sending' | 'paused' | 'done' | 'failed'
  error: string
  jobId: string | null
}

const keyOf = (brand: string, id: string) => `${brand}/${id}`

export const useStudio = defineStore('studio', () => {
  const ui = useUi()
  const auth = useAuth()
  const gate = useStudioGate()

  const brand = ref('')
  const filter = ref<StudioProjectState>('active')
  const projects = ref<LoadState<StudioProjectSummary[]>>(idle())
  const nextCursor = ref<string | null>(null)
  const moreBusy = ref(false)
  const moreError = ref('')

  const project = ref<LoadState<StudioProject>>(idle())
  const current = computed(() => (project.value.status === 'ready' ? project.value.data : null))
  const drafts = reactive<Record<string, TextDraft>>({})
  const uploads = ref<UploadState[]>([])
  const jobs = ref<Record<string, TrackedJob>>({})

  // --- list ---------------------------------------------------------------------------------------
  let listTurn = 0
  async function loadProjects() {
    if (!brand.value) return
    const mine = ++listTurn
    if (projects.value.status !== 'ready') projects.value = loading()
    moreError.value = ''
    const page = await load(() => studioService.projects(brand.value, { state: filter.value }))
    if (mine !== listTurn) return
    nextCursor.value = page.status === 'ready' ? page.data.next_cursor : null
    projects.value = page.status === 'ready' ? (page.data.items.length ? { status: 'ready', data: page.data.items } : { status: 'empty' }) : page
  }
  async function loadMore() {
    if (!nextCursor.value || moreBusy.value || projects.value.status !== 'ready') return
    const mine = listTurn
    moreBusy.value = true
    moreError.value = ''
    try {
      const page = await studioService.projects(brand.value, { state: filter.value, cursor: nextCursor.value })
      if (mine !== listTurn || projects.value.status !== 'ready') return
      const seen = new Set(projects.value.data.map((p) => p.id))
      projects.value = { status: 'ready', data: [...projects.value.data, ...page.items.filter((p) => !seen.has(p.id))] }
      nextCursor.value = page.next_cursor
    } catch (e) {
      if (mine === listTurn) moreError.value = errorText(e)
    } finally {
      moreBusy.value = false
    }
  }
  function pickBrand(id: string) {
    if (brand.value === id) return
    brand.value = id
    projects.value = idle()
    nextCursor.value = null
    void loadProjects()
    void findOpenJobs(id)
  }
  function pickFilter(s: StudioProjectState) {
    if (filter.value === s) return
    filter.value = s
    projects.value = idle()
    void loadProjects()
  }
  const createProject = (body: StudioProjectNew) => studioService.createProject(brand.value, body)

  // --- one project --------------------------------------------------------------------------------
  let projectTurn = 0
  async function loadProject(b: string, id: string) {
    const mine = ++projectTurn
    const same = current.value?.id === id && current.value.brand_id === b
    if (!same) project.value = loading()
    const next = await load(() => studioService.project(b, id))
    if (mine !== projectTurn) return
    // a refresh that fails keeps what is on screen
    if (same && next.status === 'error' && next.retryable) return
    project.value = next
  }
  const isCurrent = (b: string, id: string) => current.value?.brand_id === b && current.value.id === id
  const reload = (b: string, id: string) => (isCurrent(b, id) ? loadProject(b, id) : Promise.resolve())

  // --- title and caption --------------------------------------------------------------------------
  const draftOf = (p: StudioProject): TextDraft | null => drafts[keyOf(p.brand_id, p.id)] ?? null
  function editText(p: StudioProject, change: Partial<Pick<TextDraft, 'title' | 'caption'>>) {
    const k = keyOf(p.brand_id, p.id)
    const text = { title: p.title, caption: p.caption }
    const d = { ...(drafts[k] ?? { base: p.current_revision, from: text, ...text }), ...change }
    // back to where it started: nothing to save
    if (d.title === d.from.title && d.caption === d.from.caption) delete drafts[k]
    else drafts[k] = d
  }
  const dropText = (p: StudioProject) => void delete drafts[keyOf(p.brand_id, p.id)]
  /** After a conflict: what the person changed goes onto the newest revision, the rest follows it. Saves nothing. */
  function rebaseText(p: StudioProject) {
    const k = keyOf(p.brand_id, p.id)
    const d = drafts[k]
    if (!d) return
    const next = { title: d.title === d.from.title ? p.title : d.title, caption: d.caption === d.from.caption ? p.caption : d.caption }
    if (next.title === p.title && next.caption === p.caption) delete drafts[k]
    else drafts[k] = { base: p.current_revision, from: { title: p.title, caption: p.caption }, ...next }
  }
  /** Resolves true when the text is saved. A conflict loads the project again and keeps the draft. */
  async function saveText(p: StudioProject): Promise<boolean> {
    const d = draftOf(p)
    if (!d) return true
    const body = { base_revision: d.base, note: '', ...(d.title !== d.from.title && { title: d.title.trim() }), ...(d.caption !== d.from.caption && { caption: d.caption }) }
    try {
      await studioService.revise(p.brand_id, p.id, body)
    } catch (e) {
      if (errorCode(e) === 'revision_conflict' || isUnknownOutcome(e)) await reload(p.brand_id, p.id)
      const now = current.value
      // the answer was lost, but the project has exactly this text now
      const landed = isUnknownOutcome(e) && now && isCurrent(p.brand_id, p.id) && now.current_revision > d.base && now.title === (body.title ?? d.from.title) && now.caption === (body.caption ?? d.from.caption)
      if (!landed) throw e
    }
    // typed on while it was being saved: that stays, on top of what was saved
    const typedOn = draftOf(p) !== d
    if (!typedOn) dropText(p)
    await reload(p.brand_id, p.id)
    if (typedOn && current.value && isCurrent(p.brand_id, p.id)) rebaseText(current.value)
    void loadProjects()
    return true
  }

  // --- approval ----------------------------------------------------------------------------------
  function setApproval(p: StudioProject, a: StudioApproval) {
    if (project.value.status === 'ready' && isCurrent(p.brand_id, p.id)) project.value = { status: 'ready', data: { ...project.value.data, approval: a.status === 'active' ? a : null } }
  }
  async function approve(p: StudioProject, body: StudioApprovalInput) {
    try {
      const a = await studioService.approve(p.brand_id, p.id, body)
      setApproval(p, a)
      return a
    } catch (e) {
      if (errorCode(e) === 'revision_conflict' || isUnknownOutcome(e)) await reload(p.brand_id, p.id)
      throw e
    }
  }
  async function withdraw(p: StudioProject, a: StudioApproval) {
    try {
      setApproval(p, await studioService.withdraw(p.brand_id, p.id, a.id))
    } catch (e) {
      if (errorCode(e) === 'approval_ended' || isUnknownOutcome(e)) await reload(p.brand_id, p.id)
      throw e
    }
  }

  // --- jobs --------------------------------------------------------------------------------------
  interface Poller { since: number; misses: number; timer: ReturnType<typeof setTimeout> | null; asking: boolean }
  const pollers = new Map<string, Poller>()
  const ended = new Map<string, ((j: StudioJob) => void)[]>()
  const hidden = () => typeof document !== 'undefined' && document.hidden

  const put = (b: string, job: StudioJob, lost = false) => (jobs.value = { ...jobs.value, [job.id]: { brand: b, job, lost } })
  function finish(b: string, j: StudioJob) {
    pollers.delete(j.id)
    const then = ended.get(j.id) ?? []
    ended.delete(j.id)
    then.forEach((fn) => fn(j))
    if (j.status === 'succeeded') {
      if (j.kind === 'import' && b === brand.value) void loadProjects()
      if (j.project_id) void reload(b, j.project_id)
      ui.toast(`${jobKind(j)} finished`)
    } else if (j.status !== 'cancelled') ui.toast(`${jobKind(j)}: ${j.status === 'needs_review' ? 'outcome not known' : 'failed'}`, j.status === 'needs_review' ? 'help' : 'error')
  }
  function schedule(id: string, p: Poller) {
    if (p.timer) clearTimeout(p.timer)
    p.timer = null
    if (hidden()) return
    p.timer = setTimeout(() => void ask(id), Date.now() - p.since < POLL_FAST_FOR_MS ? POLL_MS : POLL_SLOW_MS)
  }
  async function ask(id: string) {
    const p = pollers.get(id)
    const t = jobs.value[id]
    if (!p || !t || p.asking) return
    p.asking = true
    p.timer = null
    try {
      const j = await studioService.job(t.brand, id)
      if (pollers.get(id) !== p) return
      p.misses = 0
      put(t.brand, j)
      if (!isJobOpen(j)) return finish(t.brand, j)
    } catch (e) {
      if (pollers.get(id) !== p) return
      if ((e instanceof ApiError && [401, 403, 404].includes(e.status)) || ++p.misses >= POLL_GIVE_UP) {
        pollers.delete(id)
        ended.delete(id)
        put(t.brand, jobs.value[id]?.job ?? t.job, true)
        return
      }
    } finally {
      p.asking = false
    }
    schedule(id, p)
  }
  /** Follow a job to its end, whatever screen is open. `then` runs once, with the final job. */
  function track(b: string, j: StudioJob, then?: (j: StudioJob) => void) {
    if (then) ended.set(j.id, [...(ended.get(j.id) ?? []), then])
    put(b, j)
    if (!isJobOpen(j)) return finish(b, j)
    if (pollers.has(j.id)) return
    const p: Poller = { since: Date.now(), misses: 0, timer: null, asking: false }
    pollers.set(j.id, p)
    schedule(j.id, p)
  }
  /** Look again at a job the app lost sight of. Only reads: nothing is started again. */
  function recheck(id: string) {
    const t = jobs.value[id]
    if (!t || pollers.has(id)) return
    put(t.brand, t.job)
    pollers.set(id, { since: Date.now(), misses: 0, timer: null, asking: false })
    void ask(id)
  }
  function onVisibility() {
    pollers.forEach((p, id) => {
      if (p.timer) clearTimeout(p.timer)
      p.timer = null
      if (!hidden()) void ask(id)
    })
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)

  /** Work that was going on before this page was opened. */
  async function findOpenJobs(b: string) {
    try {
      for (const j of await studioService.jobs(b, { open_only: true })) if (!pollers.has(j.id)) track(b, j)
    } catch {
      /* the list is an extra; every action's own job is followed anyway */
    }
  }
  async function cancelJob(id: string) {
    const t = jobs.value[id]
    if (!t) return
    const j = await studioService.cancelJob(t.brand, id)
    put(t.brand, j)
    if (!isJobOpen(j) && pollers.has(id)) finish(t.brand, j)
  }
  function dismissJob(id: string) {
    if (pollers.has(id)) return
    const { [id]: _, ...rest } = jobs.value
    jobs.value = rest
  }
  const jobList = computed(() => Object.values(jobs.value).filter((t) => t.brand === brand.value).sort((a, b) => b.job.created_at.localeCompare(a.job.created_at)))

  // --- import ------------------------------------------------------------------------------------
  let importing: { brand: string; folder: string; key: string } | null = null
  /** The key stays the same until Studio gave a definite answer for this folder. */
  async function startImport(folder: string) {
    const b = brand.value
    if (importing?.brand !== b || importing.folder !== folder) importing = { brand: b, folder, key: actionKey() }
    try {
      const j = await studioService.startImport(b, folder, importing.key)
      importing = null
      track(b, j)
      return j
    } catch (e) {
      if (!isUnknownOutcome(e)) importing = null
      throw e
    }
  }

  // --- uploads -----------------------------------------------------------------------------------
  const stops = new Map<string, AbortController>()
  const changeUpload = (key: string, x: Partial<UploadState>) => (uploads.value = uploads.value.map((u) => (u.key === key ? { ...u, ...x } : u)))
  async function send(key: string) {
    const u = uploads.value.find((x) => x.key === key)
    if (!u || stops.has(key)) return
    const stop = new AbortController()
    stops.set(key, stop)
    changeUpload(key, { state: 'sending', error: '' })
    const task: UploadTask = { brand: u.brand, project: u.project, file: u.file, role: u.role, license: u.license, attribution: u.attribution, id: u.id, offset: u.offset }
    try {
      const job = await runUpload(task, { signal: stop.signal, progress: (offset) => changeUpload(key, { offset, id: task.id }) })
      changeUpload(key, { state: 'done', id: null, jobId: job?.id ?? null })
      if (job) track(u.brand, job)
      else void findOpenJobs(u.brand).then(() => reload(u.brand, u.project))
    } catch (e) {
      if (stop.signal.aborted) return changeUpload(key, { state: 'paused', id: task.id })
      // an upload Studio no longer has starts again from the beginning
      const gone = errorCode(e) === 'upload_not_found'
      changeUpload(key, { state: 'failed', error: gone ? 'Studio keeps an unfinished upload for a day. This one is gone, so it has to start again.' : e instanceof FileReadError ? e.message : errorText(e), id: gone ? null : task.id, ...(gone && { offset: 0 }) })
    } finally {
      stops.delete(key)
    }
  }
  function upload(p: Pick<StudioProject, 'brand_id' | 'id'>, file: File, role: StudioUploadRole, license = '', attribution = '') {
    const key = actionKey()
    uploads.value = [...uploads.value, { key, brand: p.brand_id, project: p.id, file, role, license, attribution, id: null, offset: 0, state: 'sending', error: '', jobId: null }]
    return send(key)
  }
  const pauseUpload = (key: string) => stops.get(key)?.abort()
  /** Stop and throw away what Studio has of it. */
  async function removeUpload(key: string) {
    const u = uploads.value.find((x) => x.key === key)
    stops.get(key)?.abort()
    uploads.value = uploads.value.filter((x) => x.key !== key)
    // Studio clears unfinished uploads itself after a day, so a failure here needs no message
    if (u?.id && u.state !== 'done') await studioService.abandonUpload(u.brand, u.project, u.id).catch(() => {})
  }

  /** Something would be lost by closing the browser tab. */
  const unsaved = computed(() => Object.keys(drafts).length > 0 || uploads.value.some((u) => u.state !== 'done'))

  function reset() {
    listTurn++
    projectTurn++
    pollers.forEach((p) => p.timer && clearTimeout(p.timer))
    pollers.clear()
    ended.clear()
    stops.forEach((s) => s.abort())
    stops.clear()
    importing = null
    brand.value = ''
    filter.value = 'active'
    projects.value = idle()
    nextCursor.value = null
    project.value = idle()
    Object.keys(drafts).forEach((k) => delete drafts[k])
    uploads.value = []
    jobs.value = {}
  }
  // nothing of one account stays for the next
  watch(() => auth.hideShell, (gone) => gone && reset())
  // the brand on screen is always one the person may use
  watch(
    () => gate.list.map((b) => b.id).join(),
    () => {
      if (!gate.list.some((b) => b.id === brand.value)) {
        brand.value = ''
        if (gate.list[0]) pickBrand(gate.list[0].id)
        else projects.value = idle()
      }
    },
    { immediate: true },
  )

  return {
    brand, filter, projects, nextCursor, moreBusy, moreError, project, current, drafts, uploads, jobs, jobList, unsaved,
    loadProjects, loadMore, pickBrand, pickFilter, createProject, loadProject, draftOf, editText, dropText, rebaseText, saveText,
    approve, withdraw, track, recheck, cancelJob, dismissJob, findOpenJobs, startImport, upload, resumeUpload: send, pauseUpload, removeUpload, reset,
  }
})
