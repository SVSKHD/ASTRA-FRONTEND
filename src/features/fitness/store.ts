/**
 * Fitness workspace state (Pinia). Everything is the signed-in account's own data on Aureon
 * (docs/fitness-api.md); this store holds what's on screen and the active workout.
 *
 * The active workout survives a reload, a crash, going offline and switching devices:
 * - Aureon keeps the session, its sets and an app-state blob (rest timer deadline, cursor, half-typed
 *   inputs, sets not yet confirmed) — PUT /sessions/active/state, versioned.
 * - This device keeps a copy too (localStorage) until Aureon confirms, so a set logged offline is
 *   never lost: it is retried with the same client_id (Aureon ignores a repeat).
 *
 * Statistics and records come from Aureon's rows. Nothing here estimates or invents a number.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { uid } from '@/lib/util'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { createTask, newTaskForm } from '@/features/todo/tasks'
import { fitnessApi, fitnessAvailable, fitnessServer, FitnessError } from './api'
import { emptyFilters, fromCustom, loadCatalogue, type CatalogueItem } from './catalogue'
import { addDaysIso, mondayOf, previousFor, recordsBeaten, restAfter, trackingFor, type NewRecord } from './engine'
import type {
  ActiveState, AiPreferences, BodyMetric, Exercise, PersonalRecord, PreviousSession, Program, Routine, Scheduled, Session, Stats, Tracking, WorkoutSet,
} from './types'

export type FitnessSection = 'today' | 'library' | 'plan' | 'workout' | 'history' | 'body'
const LOCAL = 'astra-fit-active'
const DEVICE = (() => {
  try {
    let d = localStorage.getItem('astra-fit-device')
    if (!d) localStorage.setItem('astra-fit-device', (d = uid('dev')))
    return d
  } catch {
    return uid('dev')
  }
})()
const todayIso = () => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const emptyState = (): ActiveState => ({ rest_until: null, rest_total: 0, cursor: 0, extra: [], draft: {}, pending: [] })

export interface ActiveWorkout {
  session: Session
  sets: WorkoutSet[]
  state: ActiveState
  stateVersion: number
  routine: Routine | null
  previous: PreviousSession[]
}

export const useFitness = defineStore('fitness', () => {
  const ui = useUi()
  const settings = useSettings()
  const section = ref<FitnessSection>('today')
  const available = fitnessAvailable()
  const ready = ref(false)
  const loading = ref(false)
  const error = ref('')

  /* ---------- catalogue ---------- */
  /** library filters (kept here so the dashboard can open the library on a muscle) */
  const filters = reactive(emptyFilters())
  function browseMuscle(m: string) {
    Object.assign(filters, emptyFilters(), { muscle: m })
    section.value = 'library'
  }
  const catalogue = shallowRef<CatalogueItem[]>([])
  const catalogueMeta = ref<{ commit: string; count: number; license: string; source: string } | null>(null)
  const custom = ref<Exercise[]>([])
  const favorites = ref(new Set<string>())
  const items = computed(() => [...custom.value.map(fromCustom), ...catalogue.value])
  const byRef = computed(() => new Map(items.value.map((x) => [x.ref, x])))
  const item = (ref: string) => byRef.value.get(ref)
  const nameOf = (ref: string) => item(ref)?.name ?? (ref.startsWith('custom:') ? 'Deleted exercise' : ref.replace(/^cat:/, '').replace(/_/g, ' '))
  const trackingOf = (ref: string): Tracking => {
    const c = custom.value.find((e) => (e.ref || 'custom:' + e.id) === ref)
    if (c) return c.tracking
    const x = item(ref)
    return x ? trackingFor(x.category, x.equipment) : 'weight_reps'
  }

  /* ---------- plans, history, progress ---------- */
  const routines = ref<Routine[]>([])
  const programs = ref<Program[]>([])
  const schedule = ref<Scheduled[]>([])
  const history = ref<Session[]>([])
  const historyTotal = ref(0)
  const records = ref<PersonalRecord[]>([])
  const stats = ref<Stats | null>(null)
  const body = ref<BodyMetric[]>([])
  const aiPrefs = ref<AiPreferences | null>(null)
  const active = ref<ActiveWorkout | null>(null)
  /** last records just beaten (shown once after a set) */
  const justBeaten = ref<{ name: string; rec: NewRecord[] } | null>(null)

  const fail = (e: unknown, quiet = false) => {
    const m = e instanceof Error ? e.message : String(e)
    if (!quiet) ui.toast(m, 'error')
    return m
  }
  const range = () => {
    const t = todayIso()
    return { from: addDaysIso(mondayOf(t), -7), to: addDaysIso(t, 42) }
  }

  async function init(force = false) {
    if (!available || loading.value || (ready.value && !force)) return
    loading.value = true
    error.value = ''
    try {
      const cat = await loadCatalogue()
      catalogue.value = cat.items
      catalogueMeta.value = cat.meta
      const t = todayIso()
      const r = range()
      const res = await Promise.allSettled([
        fitnessApi.exercises(), fitnessApi.favorites(), fitnessApi.routines(), fitnessApi.programs(), fitnessApi.schedule(r.from, r.to),
        fitnessApi.sessions({ limit: 30 }), fitnessApi.records(), fitnessApi.stats(addDaysIso(mondayOf(t), -7 * 11), t), fitnessApi.body(), fitnessApi.aiPreferences(),
      ])
      const v = <T>(i: number) => (res[i].status === 'fulfilled' ? (res[i] as PromiseFulfilledResult<T>).value : null)
      custom.value = v<{ items: Exercise[] }>(0)?.items ?? []
      favorites.value = new Set((v<{ items: { ref: string }[] }>(1)?.items ?? []).map((f) => f.ref))
      routines.value = v<{ items: Routine[] }>(2)?.items ?? []
      programs.value = v<{ items: Program[] }>(3)?.items ?? []
      schedule.value = v<{ items: Scheduled[] }>(4)?.items ?? []
      const h = v<{ items: Session[]; total: number }>(5)
      history.value = h?.items.filter((s) => s.status === 'completed' || s.status === 'abandoned') ?? []
      historyTotal.value = h?.total ?? 0
      records.value = v<{ items: PersonalRecord[] }>(6)?.items ?? []
      stats.value = v<Stats>(7)
      body.value = v<{ items: BodyMetric[] }>(8)?.items ?? []
      aiPrefs.value = v<AiPreferences>(9)
      const firstErr = res.find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined
      if (fitnessServer.missing) error.value = (firstErr?.reason as Error)?.message ?? ''
      else if (firstErr && res.filter((x) => x.status === 'rejected').length > 3) error.value = (firstErr.reason as Error).message
      await recover()
      ready.value = true
    } catch (e) {
      error.value = fail(e, true)
    } finally {
      loading.value = false
    }
  }

  /* ---------- favorites and custom exercises ---------- */
  async function toggleFavorite(ref: string) {
    const on = !favorites.value.has(ref)
    const next = new Set(favorites.value)
    if (on) next.add(ref)
    else next.delete(ref)
    favorites.value = next
    try {
      await (on ? fitnessApi.addFavorite(ref) : fitnessApi.removeFavorite(ref))
    } catch (e) {
      const back = new Set(favorites.value)
      if (on) back.delete(ref)
      else back.add(ref)
      favorites.value = back
      fail(e)
    }
  }
  async function saveExercise(e: Partial<Exercise>, id?: string): Promise<Exercise | null> {
    try {
      const x = id ? await fitnessApi.updateExercise(id, e) : await fitnessApi.createExercise({ ...e, client_id: uid('ex') })
      custom.value = id ? custom.value.map((c) => (c.id === id ? x : c)) : [x, ...custom.value]
      ui.toast(id ? 'Exercise updated' : 'Exercise added to your library', 'fitness_center')
      return x
    } catch (err) {
      fail(err)
      return null
    }
  }
  async function deleteExercise(id: string) {
    const keep = custom.value
    custom.value = custom.value.filter((c) => c.id !== id)
    try {
      await fitnessApi.deleteExercise(id)
      ui.toast('Exercise deleted · past workouts keep its name', 'delete')
    } catch (e) {
      custom.value = keep
      fail(e)
    }
  }

  /* ---------- routines and programs ---------- */
  async function saveRoutine(r: Partial<Routine>): Promise<Routine | null> {
    try {
      const x = r.id ? await fitnessApi.updateRoutine(r.id, { ...r, version: r.version ?? 1 }) : await fitnessApi.createRoutine({ ...r, client_id: uid('rt') })
      routines.value = r.id ? routines.value.map((y) => (y.id === x.id ? x : y)) : [...routines.value, x]
      ui.toast(r.id ? 'Routine saved' : 'Routine created', 'list_alt')
      return x
    } catch (e) {
      if (e instanceof FitnessError && e.code === 'stale_version') void refreshRoutines()
      fail(e)
      return null
    }
  }
  async function refreshRoutines() {
    try {
      routines.value = (await fitnessApi.routines()).items
    } catch (e) {
      fail(e, true)
    }
  }
  async function deleteRoutine(id: string) {
    const keep = routines.value
    routines.value = routines.value.filter((r) => r.id !== id)
    try {
      await fitnessApi.deleteRoutine(id)
      ui.toast('Routine deleted · past workouts stay in your history', 'delete')
    } catch (e) {
      routines.value = keep
      fail(e)
    }
  }
  /** add an exercise to the end of a routine (3 sets of 8-12, rest from settings) */
  async function appendToRoutine(r: Routine, ref: string) {
    const pos = Math.max(-1, ...r.items.map((i) => i.position)) + 1
    const t = trackingOf(ref)
    const item = {
      exercise_ref: ref, position: pos, group_key: null, set_type: 'normal' as const, sets: 3,
      reps_min: t === 'duration' ? null : 8, reps_max: t === 'duration' ? null : 12, weight_kg: null,
      duration_s: t === 'duration' ? 30 : null, rest_s: settings.s.fitnessRest, drop_sets: [], notes: '',
    }
    return saveRoutine({ ...r, items: [...r.items, item] })
  }
  async function addTemplate(kind: 'ppl' | 'upper_lower') {
    try {
      const r = await fitnessApi.template(kind)
      routines.value = [...routines.value, ...r.items]
      ui.toast(`${r.items.length} routines added: ${r.items.map((x) => x.name).join(', ')}`, 'list_alt')
      return r.items
    } catch (e) {
      fail(e)
      return []
    }
  }
  async function saveProgram(p: Partial<Program>): Promise<Program | null> {
    try {
      const x = p.id ? await fitnessApi.updateProgram(p.id, { ...p, version: p.version ?? 1 }) : await fitnessApi.createProgram({ ...p, client_id: uid('pg') })
      programs.value = p.id ? programs.value.map((y) => (y.id === x.id ? x : y)) : [...programs.value, x]
      ui.toast(p.id ? 'Program saved' : 'Program created', 'event_repeat')
      return x
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function deleteProgram(id: string) {
    const keep = programs.value
    programs.value = programs.value.filter((p) => p.id !== id)
    try {
      await fitnessApi.deleteProgram(id)
      ui.toast('Program deleted · scheduled days stay until you remove them', 'delete')
    } catch (e) {
      programs.value = keep
      fail(e)
    }
  }

  /* ---------- schedule, with Calendar, Todo and Reminders ---------- */
  const scheduleFor = (day: string) => schedule.value.filter((s) => s.scheduled_on === day)
  const today = computed(() => scheduleFor(todayIso()))
  const routine = (id: string | null | undefined) => (id ? routines.value.find((r) => r.id === id) ?? null : null)

  /** link a scheduled workout into the app: a Calendar event, and optionally a to-do with a reminder */
  function linkDocs(s: Scheduled, o: { calendar: boolean; todo: boolean; reminder: boolean }) {
    const ws = useWorkspace()
    const r = routine(s.routine_id)
    const title = s.kind === 'rest' ? 'Rest day' : `Workout: ${r?.name ?? 'Training'}`
    const patch: Partial<Scheduled> = {}
    if (o.calendar && !s.calendar_doc_id) {
      const id = uid('e')
      const start = s.start_time
      const end = start ? (() => {
        const [h, m] = start.split(':').map(Number)
        const t = Math.min(23 * 60 + 59, h * 60 + m + 60)
        return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')
      })() : null
      ws.events = [...ws.events, { id, title, date: s.scheduled_on, start, end, allDay: !start, h: 150, src: 'local', fitness: s.id }]
      patch.calendar_doc_id = id
    }
    if (s.kind === 'workout' && o.todo && !s.todo_doc_id) {
      const f = newTaskForm({ title, date: s.scheduled_on, time: s.start_time ?? '', tags: ['fitness'] })
      f.desc = r ? r.items.map((it) => '• ' + nameOf(it.exercise_ref)).join('\n') : ''
      f.dur = 60
      f.remind = o.reminder
      f.remTime = s.start_time ?? '08:00'
      const tid = createTask(f)
      if (tid) {
        patch.todo_doc_id = tid
        const rem = ws.task(tid)?.remId
        if (rem) patch.reminder_doc_id = rem
      }
    }
    return patch
  }
  function unlinkDocs(s: Scheduled) {
    const ws = useWorkspace()
    if (s.calendar_doc_id) ws.events = ws.events.filter((e) => e.id !== s.calendar_doc_id)
    if (s.todo_doc_id) ws.tasks = ws.tasks.filter((t) => t.id !== s.todo_doc_id)
    if (s.reminder_doc_id) ws.reminders = ws.reminders.filter((r) => r.id !== s.reminder_doc_id)
  }
  async function scheduleWorkout(o: { day: string; routineId: string | null; time: string | null; kind?: 'workout' | 'rest'; calendar: boolean; todo: boolean; reminder: boolean }) {
    try {
      let s = await fitnessApi.addScheduled({
        client_id: uid('sc'),
        scheduled_on: o.day,
        start_time: o.time,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        routine_id: o.routineId,
        kind: o.kind ?? 'workout',
        status: 'planned',
      })
      const patch = linkDocs(s, o)
      if (Object.keys(patch).length) s = await fitnessApi.updateScheduled(s.id, patch).catch(() => ({ ...s, ...patch }))
      schedule.value = [...schedule.value, s].sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on))
      ui.toast(o.kind === 'rest' ? 'Rest day planned' : 'Workout scheduled', 'event')
      return s
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function scheduleProgram(p: Program, from: string, weeks: number, calendar: boolean) {
    try {
      const r = await fitnessApi.scheduleProgram(p.id, from, weeks)
      const out: Scheduled[] = []
      for (const s of r.items) {
        const patch = calendar && s.kind === 'workout' ? linkDocs(s, { calendar: true, todo: false, reminder: false }) : {}
        out.push(Object.keys(patch).length ? await fitnessApi.updateScheduled(s.id, patch).catch(() => ({ ...s, ...patch })) : s)
      }
      const seen = new Set(out.map((s) => s.id))
      schedule.value = [...schedule.value.filter((s) => !seen.has(s.id)), ...out].sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on))
      ui.toast(`${out.filter((s) => s.kind === 'workout').length} workouts and ${out.filter((s) => s.kind === 'rest').length} rest days scheduled`, 'event_repeat')
    } catch (e) {
      fail(e)
    }
  }
  async function removeScheduled(s: Scheduled) {
    const keep = schedule.value
    schedule.value = schedule.value.filter((x) => x.id !== s.id)
    try {
      await fitnessApi.deleteScheduled(s.id)
      unlinkDocs(s)
      ui.toast('Removed from your plan, calendar and to-dos', 'event_busy')
    } catch (e) {
      schedule.value = keep
      fail(e)
    }
  }
  async function setScheduledStatus(s: Scheduled, status: Scheduled['status'], sessionId?: string) {
    try {
      const x = await fitnessApi.updateScheduled(s.id, { status, ...(sessionId ? { session_id: sessionId } : {}) })
      schedule.value = schedule.value.map((y) => (y.id === x.id ? x : y))
      const ws = useWorkspace()
      if (status === 'done' && s.todo_doc_id && ws.task(s.todo_doc_id) && !ws.task(s.todo_doc_id)!.done) ws.updTask(s.todo_doc_id, { done: true })
    } catch (e) {
      fail(e, true)
    }
  }

  /* ---------- the active workout ---------- */
  function persistLocal() {
    try {
      if (active.value) localStorage.setItem(LOCAL, JSON.stringify({ session_id: active.value.session.id, state: active.value.state, version: active.value.stateVersion }))
      else localStorage.removeItem(LOCAL)
    } catch {
      /* private mode: Aureon still has the state */
    }
  }
  function readLocal(): { session_id: string; state: ActiveState; version: number } | null {
    try {
      return JSON.parse(localStorage.getItem(LOCAL) || 'null')
    } catch {
      return null
    }
  }
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> | null = null
  /** save the app state with the session (debounced; versioned so devices never overwrite each other) */
  function saveState(now = false) {
    persistLocal()
    clearTimeout(saveTimer)
    const run = async (retried = false): Promise<void> => {
      const a = active.value
      if (!a) return
      try {
        const r = await fitnessApi.saveState({ session_id: a.session.id, version: a.stateVersion, state: a.state, device_id: DEVICE })
        if (active.value === a) a.stateVersion = r.version
        persistLocal()
      } catch (e) {
        if (e instanceof FitnessError && e.code === 'stale_version' && e.detail && active.value === a) {
          // another device saved first: keep its copy, plus anything only this device has
          // Aureon sends its copy as detail.server ({ state, version }), or null when it has none yet
          const srv = (e.detail.server ?? null) as { state?: ActiveState; version?: number } | null
          const server = srv?.state ?? null
          if (server) {
            // its timer and position win; this device's unsent sets, typed inputs, added and swapped exercises are kept
            const mine = new Set((server.pending ?? []).map((p) => p.client_id))
            const local = a.state
            a.state = {
              ...emptyState(),
              ...server,
              pending: [...(server.pending ?? []), ...local.pending.filter((p) => !mine.has(p.client_id))],
              draft: { ...(server.draft ?? {}), ...local.draft },
              extra: [...(server.extra ?? []), ...local.extra.filter((r) => !(server.extra ?? []).includes(r))],
              swaps: { ...(server.swaps ?? {}), ...(local.swaps ?? {}) },
            }
          }
          a.stateVersion = Number(srv?.version ?? 0)
          persistLocal()
          if (!retried) return run(true) // write the merged copy once
        }
      }
    }
    if (now) return (saving = run().finally(() => (saving = null)))
    saveTimer = setTimeout(() => void (saving = run().finally(() => (saving = null))), 600)
  }

  async function recover() {
    let srv: Awaited<ReturnType<typeof fitnessApi.active>> = null
    try {
      srv = await fitnessApi.active()
    } catch (e) {
      fail(e, true)
      return
    }
    const local = readLocal()
    if (!srv) {
      persistLocal()
      return
    }
    const st: ActiveState = { ...emptyState(), ...((srv.state as Partial<ActiveState> | null) ?? {}) }
    if (local && local.session_id === srv.session.id) {
      // sets this device logged but Aureon never confirmed
      const known = new Set([...srv.sets.map((s) => s.client_id), ...st.pending.map((p) => p.client_id)])
      st.pending = [...st.pending, ...(local.state.pending ?? []).filter((p) => !known.has(p.client_id))]
      if ((local.version ?? 0) >= srv.state_version) Object.assign(st, { ...local.state, pending: st.pending })
    }
    const det = await fitnessApi.session(srv.session.id).catch(() => null)
    active.value = {
      session: srv.session,
      sets: mergeSets(srv.sets, st.pending),
      state: st,
      stateVersion: srv.state_version,
      routine: routine(srv.session.routine_id),
      previous: det?.previous ?? [],
    }
    persistLocal()
    if (st.pending.length) void flushPending()
  }
  const mergeSets = (server: WorkoutSet[], pending: WorkoutSet[]) => {
    const have = new Set(server.map((s) => s.client_id))
    return [...server, ...pending.filter((p) => !have.has(p.client_id))].sort((a, b) => a.exercise_position - b.exercise_position || a.set_index - b.set_index)
  }

  async function startWorkout(o: { routineId?: string | null; scheduled?: Scheduled | null; name?: string; exercises?: string[] } = {}) {
    if (active.value) {
      section.value = 'workout'
      return active.value
    }
    const r = routine(o.routineId ?? o.scheduled?.routine_id ?? null)
    try {
      const s = await fitnessApi.startSession({ client_id: uid('ss'), routine_id: r?.id ?? null, scheduled_id: o.scheduled?.id ?? null, name: o.name || r?.name || 'Workout' })
      const det = await fitnessApi.session(s.id).catch(() => null)
      // repeating a past workout without its routine: its exercises, in the order they were done
      const st = emptyState()
      if (!r && o.exercises?.length) st.extra = [...new Set(o.exercises)]
      active.value = { session: s, sets: [], state: st, stateVersion: 0, routine: r, previous: det?.previous ?? [] }
      saveState(true)
      section.value = 'workout'
      ui.toast(`${s.name} started`, 'play_arrow')
      return active.value
    } catch (e) {
      if (e instanceof FitnessError && e.code === 'active_session_exists') {
        await recover()
        section.value = 'workout'
        ui.toast('Your unfinished workout is back', 'restore')
        return active.value
      }
      fail(e)
      return null
    }
  }

  /** exercises in this workout, in order: the routine's, then any added during it */
  const workoutRefs = computed(() => {
    const a = active.value
    if (!a) return [] as { position: number; ref: string }[]
    const base = (a.routine?.items ?? []).slice().sort((x, y) => x.position - y.position).map((it) => ({ position: it.position, ref: it.exercise_ref }))
    const max = Math.max(-1, ...base.map((b) => b.position))
    const swaps = a.state.swaps ?? {}
    return [...base, ...a.state.extra.map((ref, i) => ({ position: max + 1 + i, ref }))].map((w) => ({ ...w, ref: swaps[String(w.position)]?.to ?? w.ref }))
  })
  /** the exercise done at a position now (after any swap) */
  function refAt(position: number): string | null {
    return workoutRefs.value.find((w) => w.position === position)?.ref ?? null
  }

  async function flushPending() {
    const a = active.value
    if (!a || !a.state.pending.length) return
    const batch = a.state.pending.slice(0, 100)
    try {
      const r = await fitnessApi.addSets(a.session.id, batch)
      const saved = 'items' in (r as object) ? (r as { items: WorkoutSet[] }).items : [r as WorkoutSet]
      const by = new Map(saved.map((s) => [s.client_id, s]))
      a.sets = a.sets.map((s) => by.get(s.client_id) ?? s)
      a.state.pending = a.state.pending.filter((p) => !by.has(p.client_id))
      saveState()
    } catch (e) {
      if (!(e instanceof FitnessError) || e.code === 'network' || e.status >= 500) return // kept; retried later
      // refused by validation: drop it and say why
      a.state.pending = a.state.pending.filter((p) => !batch.includes(p))
      a.sets = a.sets.filter((s) => !batch.some((b) => b.client_id === s.client_id))
      fail(e)
      saveState()
    }
  }
  if (typeof window !== 'undefined') window.addEventListener('online', () => void flushPending())

  /** log one completed set; starts the rest timer; tells you about a new record */
  async function logSet(position: number, v: { reps: number | null; weight_kg: number | null; duration_s: number | null; set_type?: WorkoutSet['set_type']; rpe?: number | null; parent?: WorkoutSet | null }) {
    const a = active.value
    if (!a) return null
    const ref = refAt(position)
    if (!ref) return null
    const idx = a.sets.filter((s) => s.exercise_position === position).length
    const it = a.routine?.items.find((x) => x.position === position)
    const s: WorkoutSet = {
      id: 'local-' + uid(''),
      client_id: uid('set'),
      exercise_ref: ref,
      exercise_name: nameOf(ref),
      exercise_position: position,
      set_index: idx,
      set_type: v.set_type ?? 'normal',
      group_key: it?.group_key ?? null,
      parent_set_id: v.parent?.id ?? null,
      reps: v.reps,
      weight_kg: v.weight_kg,
      duration_s: v.duration_s,
      distance_m: null,
      rpe: v.rpe ?? null,
      rest_s: null,
      completed: true,
      completed_at: new Date().toISOString(),
      substituted_from: a.state.swaps?.[String(position)]?.from ?? null,
      notes: '',
      updated_at: new Date().toISOString(),
    }
    const beaten = recordsBeaten(s, records.value, a.sets)
    a.sets = [...a.sets, s]
    a.state.pending = [...a.state.pending, s]
    delete a.state.draft[String(position)]
    // rest: none between superset partners; the item's rest (or your default) after
    const rest = a.routine ? restAfter(a.routine.items, position) : settings.s.fitnessRest
    if (settings.s.fitnessAutoRest && rest > 0 && v.set_type !== 'drop') startRest(it?.rest_s ?? rest)
    saveState()
    if (beaten.length) justBeaten.value = { name: s.exercise_name, rec: beaten }
    await flushPending()
    return s
  }
  async function editSet(set: WorkoutSet, patch: Partial<WorkoutSet>) {
    const a = active.value
    const sessionId = a?.sets.includes(set) ? a.session.id : null
    if (a && sessionId) a.sets = a.sets.map((s) => (s === set ? { ...s, ...patch } : s))
    if (typeof set.id === 'string' && set.id.startsWith('local-')) {
      if (a) a.state.pending = a.state.pending.map((p) => (p.client_id === set.client_id ? { ...p, ...patch } : p))
      saveState()
      return
    }
    try {
      const x = await fitnessApi.updateSet(sessionId ?? '', set.id, patch)
      if (a && sessionId) a.sets = a.sets.map((s) => (s.client_id === x.client_id ? x : s))
    } catch (e) {
      fail(e)
    }
  }
  async function deleteSet(set: WorkoutSet) {
    const a = active.value
    if (!a) return
    a.sets = a.sets.filter((s) => s.client_id !== set.client_id)
    if (a.state.pending.some((p) => p.client_id === set.client_id)) {
      a.state.pending = a.state.pending.filter((p) => p.client_id !== set.client_id)
      saveState()
      return
    }
    try {
      await fitnessApi.deleteSet(a.session.id, set.id)
    } catch (e) {
      a.sets = [...a.sets, set]
      fail(e)
    }
  }
  /** swap the exercise at a position for the rest of this workout (keeps what was done) */
  function substitute(position: number, ref: string) {
    const a = active.value
    if (!a) return
    const from = refAt(position)
    if (!from || from === ref) return
    const orig = a.state.swaps?.[String(position)]?.from ?? from
    a.state.swaps = { ...(a.state.swaps ?? {}), [String(position)]: { from: orig, to: ref } }
    a.state.draft[String(position)] = {}
    saveState()
    ui.toast(`Swapped ${from ? nameOf(from) : 'exercise'} for ${nameOf(ref)}`, 'swap_horiz')
  }
  function addExercise(ref: string) {
    const a = active.value
    if (!a) return
    a.state.extra = [...a.state.extra, ref]
    a.state.cursor = workoutRefs.value.length - 1
    saveState()
  }
  function startRest(seconds: number) {
    const a = active.value
    if (!a) return
    a.state.rest_until = Date.now() + seconds * 1000
    a.state.rest_total = seconds
    saveState()
  }
  function stopRest() {
    const a = active.value
    if (!a) return
    a.state.rest_until = null
    saveState()
  }
  function setCursor(i: number) {
    const a = active.value
    if (!a) return
    a.state.cursor = Math.max(0, Math.min(i, workoutRefs.value.length - 1))
    saveState()
  }
  function setDraft(position: number, d: { reps?: string; kg?: string; seconds?: string }) {
    const a = active.value
    if (!a) return
    a.state.draft[String(position)] = { ...(a.state.draft[String(position)] ?? {}), ...d }
    saveState()
  }

  async function transition(action: 'pause' | 'resume' | 'complete' | 'abandon') {
    const a = active.value
    if (!a) return false
    if (action === 'complete' || action === 'abandon') {
      await flushPending()
      if (a.state.pending.length) {
        ui.toast(`${a.state.pending.length} set${a.state.pending.length > 1 ? 's are' : ' is'} not saved on Aureon yet. Connect and try again.`, 'cloud_off')
        return false
      }
      if (saving) await saving
    }
    try {
      const s = await fitnessApi.updateSession(a.session.id, { version: a.session.version, action })
      if (action === 'pause' || action === 'resume') {
        a.session = s
        if (action === 'pause') a.state.rest_until = null
        saveState()
        return true
      }
      const sched = schedule.value.find((x) => x.id === s.scheduled_id)
      if (sched && action === 'complete') await setScheduledStatus(sched, 'done', s.id)
      active.value = null
      persistLocal()
      history.value = [s, ...history.value]
      historyTotal.value++
      ui.toast(action === 'complete' ? 'Workout complete · saved to your history' : 'Workout discarded', action === 'complete' ? 'task_alt' : 'delete')
      void refreshProgress()
      return true
    } catch (e) {
      if (e instanceof FitnessError && e.code === 'stale_version') await recover()
      fail(e)
      return false
    }
  }

  async function refreshProgress() {
    const t = todayIso()
    const [r, st] = await Promise.allSettled([fitnessApi.records(), fitnessApi.stats(addDaysIso(mondayOf(t), -7 * 11), t)])
    if (r.status === 'fulfilled') records.value = r.value.items
    if (st.status === 'fulfilled') stats.value = st.value
  }

  /* ---------- history ---------- */
  async function loadMoreHistory() {
    try {
      const p = await fitnessApi.sessions({ limit: 30, offset: history.value.length })
      const seen = new Set(history.value.map((s) => s.id))
      history.value = [...history.value, ...p.items.filter((s) => !seen.has(s.id) && s.status !== 'active' && s.status !== 'paused')]
      historyTotal.value = p.total
    } catch (e) {
      fail(e)
    }
  }
  async function editSession(s: Session, patch: { name?: string; notes?: string; started_at?: string; ended_at?: string }) {
    try {
      const x = await fitnessApi.updateSession(s.id, { version: s.version, ...patch })
      history.value = history.value.map((y) => (y.id === x.id ? x : y))
      void refreshProgress()
      return x
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function deleteSession(s: Session) {
    const keep = history.value
    history.value = history.value.filter((x) => x.id !== s.id)
    try {
      await fitnessApi.deleteSession(s.id)
      historyTotal.value = Math.max(0, historyTotal.value - 1)
      ui.toast('Workout deleted · records updated', 'delete')
      void refreshProgress()
    } catch (e) {
      history.value = keep
      fail(e)
    }
  }

  /* ---------- body ---------- */
  async function addBody(m: Partial<BodyMetric>) {
    try {
      const x = await fitnessApi.addBody({ ...m, client_id: uid('bm') })
      body.value = [x, ...body.value].sort((a, b) => b.measured_at.localeCompare(a.measured_at))
      ui.toast('Measurement saved', 'monitor_weight')
      return x
    } catch (e) {
      fail(e)
      return null
    }
  }
  async function deleteBody(m: BodyMetric) {
    const keep = body.value
    body.value = body.value.filter((x) => x.id !== m.id)
    try {
      await fitnessApi.deleteBody(m.id)
    } catch (e) {
      body.value = keep
      fail(e)
    }
  }

  /* ---------- privacy ---------- */
  async function exportAll() {
    try {
      const data = await fitnessApi.exportAll()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `astra-fitness-${todayIso()}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      ui.toast('Your fitness data was downloaded', 'download')
    } catch (e) {
      fail(e)
    }
  }
  async function deleteAll() {
    try {
      const r = await fitnessApi.deleteAll()
      for (const s of schedule.value) unlinkDocs(s)
      custom.value = []
      favorites.value = new Set()
      routines.value = []
      programs.value = []
      schedule.value = []
      history.value = []
      historyTotal.value = 0
      records.value = []
      body.value = []
      active.value = null
      persistLocal()
      void refreshProgress()
      const n = Object.values(r.deleted).reduce((a, b) => a + b, 0)
      ui.toast(`Deleted all your fitness data (${n} records)`, 'delete_forever')
      return true
    } catch (e) {
      fail(e)
      return false
    }
  }

  /* ---------- AI (optional) ---------- */
  async function setAi(p: { consent_external_ai?: boolean; workflows?: Partial<AiPreferences['workflows']> }) {
    try {
      aiPrefs.value = await fitnessApi.setAiPreferences(p)
    } catch (e) {
      fail(e)
    }
  }

  const exerciseHistory = reactive<Record<string, PreviousSession[]>>({})
  async function loadExerciseHistory(ref: string, limit = 20) {
    try {
      exerciseHistory[ref] = (await fitnessApi.exerciseHistory(ref, limit)).items
    } catch (e) {
      fail(e, true)
      exerciseHistory[ref] = []
    }
    return exerciseHistory[ref]
  }
  /** last time's sets: from the session's own previous (routine), else this exercise's own history */
  const previousOf = (ref: string) => {
    if (!active.value) return []
    const own = previousFor(active.value.previous, ref)
    return own.length ? own : previousFor(exerciseHistory[ref] ?? [], ref)
  }
  // exercises added, swapped in or repeated without a routine: fetch their last time once
  watch(
    () => workoutRefs.value.map((w) => w.ref),
    (refs) => {
      for (const ref of new Set(refs)) if (active.value && !previousFor(active.value.previous, ref).length && !(ref in exerciseHistory)) void loadExerciseHistory(ref, 1)
    },
  )

  return {
    section, available, ready, loading, error, server: fitnessServer,
    filters, browseMuscle, catalogue, catalogueMeta, custom, favorites, items, item, nameOf, trackingOf, toggleFavorite, saveExercise, deleteExercise,
    routines, programs, schedule, today, scheduleFor, routine, saveRoutine, appendToRoutine, deleteRoutine, addTemplate, saveProgram, deleteProgram,
    scheduleWorkout, scheduleProgram, removeScheduled, setScheduledStatus,
    active, workoutRefs, refAt, startWorkout, logSet, editSet, deleteSet, substitute, addExercise, startRest, stopRest, setCursor, setDraft, transition, justBeaten, previousOf,
    history, historyTotal, loadMoreHistory, editSession, deleteSession,
    records, stats, refreshProgress, body, addBody, deleteBody, exerciseHistory, loadExerciseHistory,
    exportAll, deleteAll, aiPrefs, setAi,
    init, todayIso,
  }
})
