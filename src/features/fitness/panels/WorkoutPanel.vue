<script setup lang="ts">
/**
 * The active workout: every exercise with its planned sets, last time's numbers, what you've
 * logged, and the input for the next set. Supersets run back to back; drop-set steps follow their
 * set; a rest timer (a deadline, so it survives reloads) starts after each set. Pause, resume,
 * swap an exercise, add one, finish. Voice: the mic understands "log 12 reps", "rest 60" etc.
 *
 * Signature motion: a logged set settles into its exercise and the exercise's muscles light up;
 * the rest ring empties from the real deadline. Ticks only while visible; nothing runs otherwise.
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { haptic } from '@/interaction/device'
import { relDate } from '@/lib/date'
import { useFitness } from '../store'
import { checkSet, dropWeight, setNumber, elapsedSeconds, fmtDuration, fmtWeight, fromKg, planSets, RECORD_LABEL, restRemaining, type PlannedSet } from '../engine'
import { describeIntent, parseFitness } from '../voice'
import { runFitnessIntent } from '../voiceActions'
import { speechSupported, startRecognition, type Recognizer } from '@/features/bubbles/speech'
import MuscleMap from '../MuscleMap.vue'
import type { SetType, WorkoutSet } from '../types'
import { isApproved, movementFor } from '../three/registry'

/** loads three.js only when a 3D movement is opened */
const Exercise3DViewer = defineAsyncComponent(() => import('../three/Exercise3DViewer.vue'))

const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const a = computed(() => fit.active)

/* one clock, only while this screen is on and the page is visible */
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
const run = () => {
  clearInterval(tick)
  if (document.visibilityState === 'visible' && a.value) tick = setInterval(() => (now.value = Date.now()), a.value.state.rest_until ? 250 : 1000)
}
const onVis = () => {
  now.value = Date.now()
  run()
}
onMounted(() => {
  run()
  document.addEventListener('visibilitychange', onVis)
})
onBeforeUnmount(() => {
  clearInterval(tick)
  document.removeEventListener('visibilitychange', onVis)
})
watch(() => [a.value?.session.id, a.value?.state.rest_until], run)

/* keep the screen on while a workout is open and visible (Settings can turn it off) */
let lock: { release: () => Promise<void> } | null = null
async function syncWakeLock() {
  const want = !!a.value && a.value.session.status === 'active' && s.s.fitnessAwake && document.visibilityState === 'visible'
  if (!want) return void (lock?.release().catch(() => {}), (lock = null))
  if (lock) return
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
    if (wl) lock = await wl.request('screen')
  } catch {
    lock = null // not allowed (battery saver, unsupported): the workout works the same
  }
}
watch(() => [a.value?.session.id, a.value?.session.status, s.s.fitnessAwake], () => void syncWakeLock(), { immediate: true })
document.addEventListener('visibilitychange', syncWakeLock)
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', syncWakeLock)
  lock?.release().catch(() => {})
  lock = null
})

/* a workout left running for hours: ask, never finish it by itself */
const STALE_S = 4 * 3600
const staleSeen = ref('')
const stale = computed(() => !!a.value && staleSeen.value !== a.value.session.id && elapsedSeconds(a.value.session, now.value) > STALE_S)

const elapsed = computed(() => (a.value ? fmtDuration(elapsedSeconds(a.value.session, now.value)) : '0:00'))
const restLeft = computed(() => (a.value ? restRemaining(a.value.state.rest_until, now.value) : 0))
const restPct = computed(() => (a.value && a.value.state.rest_total ? restLeft.value / a.value.state.rest_total : 0))
let restWasOn = false
watch(restLeft, (v) => {
  if (v > 0) restWasOn = true
  else if (restWasOn && a.value?.state.rest_until) {
    restWasOn = false
    haptic()
    fit.stopRest()
    ui.toast('Rest over · next set', 'timer')
  }
})

/* exercises with their plan, done sets and last time */
interface Block {
  position: number
  ref: string
  name: string
  group: string | null
  plan: PlannedSet[]
  done: WorkoutSet[]
  prev: WorkoutSet[]
  primary: string[]
  secondary: string[]
  swapped: string | null
}
const blocks = computed<Block[]>(() => {
  const w = a.value
  if (!w) return []
  return fit.workoutRefs.map((r) => {
    const items = w.routine?.items.filter((it) => it.position === r.position) ?? []
    const x = fit.item(r.ref)
    return {
      position: r.position,
      ref: r.ref,
      name: fit.nameOf(r.ref),
      group: items[0]?.group_key ?? null,
      plan: planSets(items.map((it) => ({ ...it, exercise_ref: r.ref }))),
      done: w.sets.filter((st) => st.exercise_position === r.position).sort((p, q) => p.set_index - q.set_index),
      prev: fit.previousOf(r.ref),
      primary: x?.primary ?? [],
      secondary: x?.secondary ?? [],
      swapped: w.state.swaps?.[String(r.position)]?.from ?? null,
    }
  })
})
const cursor = computed(() => a.value?.state.cursor ?? 0)
/** the 3D movement open in the current exercise's card (one at a time; closes when the cursor moves) */
const open3d = ref<number | null>(null)
const has3d = (ref: string) => s.s.fitness3d && isApproved(movementFor(ref), s.s.fitness3dReview)
watch(cursor, () => (open3d.value = null))
const trained = computed(() => {
  const p = new Set<string>()
  for (const b of blocks.value) if (b.done.length) b.primary.forEach((m) => p.add(m))
  return [...p]
})
const totalDone = computed(() => a.value?.sets.filter((x) => x.completed).length ?? 0)
const totalPlanned = computed(() => blocks.value.reduce((n, b) => n + b.plan.length, 0))

/* the next-set inputs, per position: draft (survives reloads) else plan else last time */
function nextPlan(b: Block): PlannedSet | null {
  return b.plan[b.done.length] ?? null
}
/** what was done, then what is still planned: the order sets are numbered in */
function seqTypes(b: Block): SetType[] {
  return [...b.done.map((x) => x.set_type), ...b.plan.slice(b.done.length).map((p) => p.set_type), 'normal']
}
function field(b: Block, k: 'reps' | 'kg' | 'seconds'): string {
  const d = a.value?.state.draft[String(b.position)]
  if (d && d[k] != null) return d[k]!
  const p = nextPlan(b)
  const last = b.done.at(-1)
  const prev = b.prev[b.done.length]
  if (k === 'reps') return String(p?.reps ?? last?.reps ?? prev?.reps ?? '')
  if (k === 'kg') {
    const drop = p?.set_type === 'drop' && p.weight_kg == null ? dropWeight((b.done[p.drop_of ?? -1] ?? last)?.weight_kg, p.weight_pct) : null
    const kg = p?.weight_kg ?? drop ?? last?.weight_kg ?? prev?.weight_kg
    return kg == null ? '' : String(fromKg(kg, unit.value))
  }
  return String(p?.duration_s ?? last?.duration_s ?? prev?.duration_s ?? '')
}
const errs = ref<Record<number, string>>({})
async function log(b: Block) {
  const tracking = fit.trackingOf(b.ref)
  const c = checkSet({ reps: field(b, 'reps'), kg: field(b, 'kg'), seconds: field(b, 'seconds') }, tracking, unit.value)
  if (!c.ok) return void (errs.value = { ...errs.value, [b.position]: c.error })
  errs.value = { ...errs.value, [b.position]: '' }
  const p = nextPlan(b)
  // logged sets line up with planned ones by index, so a drop step's parent is the logged set at its plan index
  const parent = p?.drop_of != null ? (b.done[p.drop_of] ?? b.done.at(-1) ?? null) : null
  haptic()
  await fit.logSet(b.position, { ...c, set_type: p?.set_type ?? 'normal', parent })
  advance(b)
  // keep the next set in view, above the rest timer
  await nextTick()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  document.querySelector('article.ex.cur form.next')?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
}
/** after a set: the superset partner next, else stay until this exercise's plan is done */
function advance(b: Block) {
  const i = blocks.value.findIndex((x) => x.position === b.position)
  const fresh = blocks.value[i]
  if (b.group) {
    const partners = blocks.value.filter((x) => x.group === b.group)
    const j = partners.findIndex((x) => x.position === b.position)
    const next = partners[(j + 1) % partners.length]
    const anyLeft = partners.some((x) => x.done.length < Math.max(x.plan.length, 1))
    if (anyLeft) return fit.setCursor(blocks.value.findIndex((x) => x.position === next.position))
  }
  if (fresh && fresh.plan.length && fresh.done.length >= fresh.plan.length) fit.setCursor(i + 1)
}
function setMenu(e: MouseEvent, st: WorkoutSet) {
  ui.openMenu(e, [
    { icon: 'edit', label: 'Change reps', run: () => editNum(st, 'reps') },
    ...(st.weight_kg != null || fit.trackingOf(st.exercise_ref).startsWith('weight') ? [{ icon: 'scale', label: 'Change weight', run: () => editNum(st, 'weight_kg') }] : []),
    { icon: st.set_type === 'warmup' ? 'local_fire_department' : 'whatshot', label: st.set_type === 'warmup' ? 'Mark as working set' : 'Mark as warm-up', run: () => fit.editSet(st, { set_type: st.set_type === 'warmup' ? 'normal' : 'warmup' }) },
    { sep: true },
    { icon: 'delete', label: 'Delete set', danger: true, run: () => fit.deleteSet(st) },
  ])
}
/* inline editing of a logged set (no browser prompt) */
const editing = ref<{ cid: string; k: 'reps' | 'weight_kg'; v: string } | null>(null)
function editNum(st: WorkoutSet, k: 'reps' | 'weight_kg') {
  editing.value = { cid: st.client_id, k, v: k === 'reps' ? String(st.reps ?? '') : String(st.weight_kg == null ? '' : fromKg(st.weight_kg, unit.value)) }
}
function commitEdit(st: WorkoutSet) {
  const e = editing.value
  editing.value = null
  if (!e) return
  const c = checkSet({ reps: e.k === 'reps' ? e.v : String(st.reps ?? ''), kg: e.k === 'weight_kg' ? e.v : st.weight_kg == null ? '' : String(fromKg(st.weight_kg, unit.value)), seconds: String(st.duration_s ?? '') }, fit.trackingOf(st.exercise_ref), unit.value)
  if (!c.ok) return ui.toast(c.error, 'error')
  void fit.editSet(st, { reps: c.reps, weight_kg: c.weight_kg })
}
const setLabel = (st: { reps: number | null; weight_kg: number | null; duration_s: number | null }) =>
  [st.reps != null ? `${st.reps}` : '', st.weight_kg != null ? `× ${fmtWeight(st.weight_kg, unit.value)}` : '', st.duration_s ? fmtDuration(st.duration_s) : ''].filter(Boolean).join(' ') || '—'
const planLabel = (p: PlannedSet) =>
  [p.reps != null ? (p.reps_max && p.reps_max !== p.reps ? `${p.reps}–${p.reps_max}` : `${p.reps}`) : '', p.weight_kg != null ? `× ${fmtWeight(p.weight_kg, unit.value)}` : '', p.duration_s ? fmtDuration(p.duration_s) : ''].filter(Boolean).join(' ')

function swap(b: Block) {
  ui.open('fitPick', { title: `Swap ${b.name}`, swapFor: b.ref, onPick: (refs: string[]) => fit.substitute(b.position, refs[0]) })
}
function addEx() {
  ui.open('fitPick', { title: 'Add an exercise', onPick: (refs: string[]) => refs.forEach((r) => fit.addExercise(r)) })
}
function finishMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { icon: 'add', label: 'Add an exercise', run: addEx },
    { icon: 'timer', label: `Rest ${s.s.fitnessRest} s now`, run: () => fit.startRest(s.s.fitnessRest) },
    { sep: true },
    { icon: 'delete', label: 'Discard this workout', danger: true, run: () => void fit.transition('abandon') },
  ])
}
async function finish() {
  if (!totalDone.value) return ui.toast('Log at least one set, or discard the workout from the menu', 'info')
  await fit.transition('complete')
  fit.section = 'history'
}

/* voice: deterministic commands from the mic */
const listening = ref(false)
const heard = ref('')
let rec: Recognizer | null = null
function mic() {
  if (listening.value) {
    rec?.stop()
    listening.value = false
    return
  }
  if (!speechSupported()) return ui.toast('This browser has no speech recognition. Use the fields, or Bubbles.', 'mic_off')
  heard.value = ''
  listening.value = true
  rec = startRecognition('en', {
    partial: (t) => (heard.value = t),
    final: (t) => {
      listening.value = false
      if (!t.trim()) return
      const i = parseFitness(t)
      if (!i) return ui.toast(`Didn’t catch a command in “${t}”. Try “log 12 reps” or “rest 60”.`, 'mic_off')
      ui.toast(describeIntent(i) + '…', 'mic')
      void runFitnessIntent(i).then((m) => ui.toast(m, 'record_voice_over'))
    },
    error: (m) => {
      listening.value = false
      ui.toast(m, 'mic_off')
    },
  })
  if (!rec) listening.value = false
}
onBeforeUnmount(() => rec?.abort())
const startFrom = (id: string | null) => fit.startWorkout({ routineId: id })
const plannedToday = computed(() => fit.today.filter((x) => x.kind === 'workout' && x.status === 'planned'))
</script>

<template>
  <!-- nothing running: start one -->
  <ScrollArea v-if="!a" content-class="flex flex-col gap-3 p-3 pb-10 md:p-4">
    <section class="card items-center text-center">
      <span class="ms text-[40px] text-text3">fitness_center</span>
      <p class="m-0 font-[650]">No workout running</p>
      <p class="m-0 text-[.88em] text-text2">Start from a routine, today’s plan, or an empty workout. An unfinished workout comes back after a reload or on another device.</p>
      <div class="flex flex-wrap justify-center gap-2">
        <button v-for="t in plannedToday" :key="t.id" class="btn btn-primary" @click="fit.startWorkout({ scheduled: t })"><span class="ms text-[18px]">today</span>{{ fit.routine(t.routine_id)?.name ?? 'Today’s workout' }}</button>
        <button class="btn btn-quiet" @click="startFrom(null)"><span class="ms text-[18px]">add</span>Empty workout</button>
      </div>
    </section>
    <section v-if="fit.routines.length" class="flex flex-col gap-2" aria-label="Your routines">
      <h2 class="label m-0">Your routines</h2>
      <button v-for="r in fit.routines" :key="r.id" class="rt" @click="startFrom(r.id)">
        <span class="flex min-w-0 flex-1 flex-col text-left">
          <span class="truncate font-[600]">{{ r.name }}</span>
          <span class="truncate text-[.78em] text-text2">{{ r.items.length }} exercises · {{ r.items.map((i) => fit.nameOf(i.exercise_ref)).slice(0, 3).join(', ') }}{{ r.items.length > 3 ? '…' : '' }}</span>
        </span>
        <span class="ms text-[22px] text-accent">play_circle</span>
      </button>
    </section>
  </ScrollArea>

  <!-- the workout -->
  <div v-else class="relative flex h-full min-h-0 flex-col">
    <header class="wh">
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate font-[680]">{{ a.session.name }}</span>
        <span class="text-[.8em] text-text2" aria-live="off">
          <span class="tabular-nums">{{ elapsed }}</span> · {{ totalDone }}{{ totalPlanned ? ' of ' + totalPlanned : '' }} sets{{ a.session.status === 'paused' ? ' · paused' : '' }}{{ a.state.pending.length ? ` · ${a.state.pending.length} waiting to sync` : '' }}
        </span>
      </div>
      <button class="icon-btn" :class="{ live: listening }" :aria-label="listening ? 'Stop listening' : 'Voice command'" :data-tip="'Say “log 12 reps”, “record 20 kg”, “rest 60”'" @click="mic"><span class="ms text-[21px]">{{ listening ? 'graphic_eq' : 'mic' }}</span></button>
      <button v-if="a.session.status === 'paused'" class="btn btn-quiet" @click="fit.transition('resume')"><span class="ms text-[18px]">play_arrow</span>Resume</button>
      <button v-else class="icon-btn" aria-label="Pause workout" data-tip="Pause" @click="fit.transition('pause')"><span class="ms text-[21px]">pause</span></button>
      <button class="icon-btn" aria-label="More" @click="finishMenu"><span class="ms text-[21px]">more_horiz</span></button>
      <button class="btn btn-primary" @click="finish">Finish</button>
    </header>
    <p v-if="listening" class="m-0 px-4 pb-1 text-[.84em] text-text2" aria-live="polite"><span class="ms align-middle text-[16px] text-accent">mic</span> {{ heard || 'Listening…' }}</p>
    <div v-if="stale" class="pr" role="status">
      <span class="ms text-[20px]">schedule</span>
      <span class="min-w-0 flex-1">This workout has been open for {{ Math.floor(elapsedSeconds(a.session, now) / 3600) }} hours. Still going?</span>
      <button class="chip" @click="staleSeen = a.session.id">Keep going</button>
      <button class="chip" @click="finish">Finish</button>
    </div>
    <div v-if="fit.justBeaten" class="pr" role="status">
      <span class="ms text-[20px]">trophy</span>
      <span class="min-w-0 flex-1">New record · {{ fit.justBeaten.name }}: {{ fit.justBeaten.rec.map((r) => RECORD_LABEL[r.kind] + ' ' + (r.kind === 'max_weight' ? fmtWeight(r.value, unit) : r.kind === 'max_duration' ? fmtDuration(r.value) : r.value)).join(', ') }}</span>
      <button class="icon-btn !text-current" aria-label="Dismiss" @click="fit.justBeaten = null"><span class="ms text-[18px]">close</span></button>
    </div>

    <ScrollArea class="min-h-0 flex-1" content-class="flex flex-col gap-3 p-3 pb-32 md:p-4">
      <div class="flex justify-center">
        <MuscleMap :primary="trained" :size="120" :labels="false" />
      </div>
      <p v-if="!blocks.length" class="m-0 py-6 text-center text-[.9em] text-text3">Add an exercise to begin.</p>
      <article v-for="(b, i) in blocks" :key="b.position" class="ex" :class="{ cur: i === cursor, ss: b.group }" :aria-current="i === cursor ? 'step' : undefined" @focusin="i !== cursor && fit.setCursor(i)">
        <header class="flex items-center gap-2">
          <span v-if="b.group" class="chip cursor-default !h-6 !px-2 text-accent">{{ b.group }}</span>
          <button class="min-w-0 flex-1 border-0 bg-transparent p-0 text-left" @click="ui.open('fitExercise', { exRef: b.ref })">
            <span class="block truncate font-[650] text-text">{{ b.name }}</span>
            <span class="block truncate text-[.76em] text-text2">
              {{ b.swapped ? `instead of ${fit.nameOf(b.swapped)} · ` : '' }}{{ b.prev.length ? 'Last time: ' + b.prev.map(setLabel).join(', ') : 'No previous record' }}
            </span>
          </button>
          <button
            v-if="i === cursor && has3d(b.ref)"
            class="icon-btn"
            :class="{ on3d: open3d === b.position }"
            :aria-pressed="open3d === b.position"
            :aria-label="`3D movement of ${b.name}`"
            data-tip="3D movement"
            @click="open3d = open3d === b.position ? null : b.position"
          >
            <span class="ms text-[20px]">view_in_ar</span>
          </button>
          <button class="icon-btn" :aria-label="`Swap ${b.name}`" data-tip="Swap exercise" @click="swap(b)"><span class="ms text-[20px]">swap_horiz</span></button>
        </header>
        <Exercise3DViewer
          v-if="i === cursor && open3d === b.position && fit.item(b.ref)"
          :key="b.ref"
          :ex-ref="b.ref"
          :primary="fit.item(b.ref)!.primary"
          :secondary="fit.item(b.ref)!.secondary"
          :name="b.name"
          compact
          :height="250"
          @unavailable="(why: string) => why !== 'webgl' && (open3d = null)"
        />

        <ol v-if="b.done.length" class="m-0 flex list-none flex-col gap-1 p-0" aria-label="Done">
          <li v-for="(st, k) in b.done" :key="st.client_id" class="srow done">
            <span class="n">{{ setNumber(b.done.map((x) => x.set_type), k) }}</span>
            <template v-if="editing?.cid === st.client_id">
              <input v-model="editing.v" class="field !h-8 !w-24" inputmode="decimal" :aria-label="editing.k === 'reps' ? 'Reps' : 'Weight'" @keydown.enter.prevent="commitEdit(st)" @keydown.esc="editing = null" @blur="commitEdit(st)" />
            </template>
            <span v-else class="flex-1 tabular-nums">{{ setLabel(st) }}</span>
            <span v-if="typeof st.id === 'string' && st.id.startsWith('local-')" class="ms text-[16px] text-text3" aria-label="Waiting to sync">cloud_upload</span>
            <span v-else class="ms text-[17px] text-ok" aria-label="Saved">check_circle</span>
            <button class="icon-btn !h-8 !w-8" :aria-label="`Set ${k + 1} options`" @click="setMenu($event, st)"><span class="ms text-[18px]">more_horiz</span></button>
          </li>
        </ol>

        <form class="next" :aria-label="`Next set of ${b.name}`" @submit.prevent="log(b)">
          <span class="n">{{ setNumber(seqTypes(b), b.done.length) }}</span>
          <template v-if="fit.trackingOf(b.ref) !== 'duration'">
            <label class="in"><span class="sr-only">Reps</span><input :value="field(b, 'reps')" inputmode="numeric" class="field" placeholder="reps" @input="fit.setDraft(b.position, { reps: ($event.target as HTMLInputElement).value })" /><span class="u">reps</span></label>
            <label v-if="fit.trackingOf(b.ref).startsWith('weight')" class="in"><span class="sr-only">Weight</span><input :value="field(b, 'kg')" inputmode="decimal" class="field" placeholder="0" @input="fit.setDraft(b.position, { kg: ($event.target as HTMLInputElement).value })" /><span class="u">{{ unit }}</span></label>
          </template>
          <label v-else class="in"><span class="sr-only">Seconds</span><input :value="field(b, 'seconds')" inputmode="numeric" class="field" placeholder="sec" @input="fit.setDraft(b.position, { seconds: ($event.target as HTMLInputElement).value })" /><span class="u">s</span></label>
          <button type="submit" class="btn btn-primary !px-3" :aria-label="`Log set ${b.done.length + 1} of ${b.name}`"><span class="ms text-[19px]">check</span><span class="max-sm:hidden">Log</span></button>
        </form>
        <ol v-if="b.plan.length > b.done.length + 1" class="m-0 flex list-none flex-col gap-1 p-0" aria-label="Still planned">
          <li v-for="(p, k) in b.plan.slice(b.done.length + 1)" :key="'p' + k" class="srow todo">
            <span class="n">{{ setNumber(seqTypes(b), b.done.length + k + 1) }}</span>
            <span class="flex-1 tabular-nums text-text3">{{ planLabel(p) || 'planned' }}</span>
          </li>
        </ol>
        <p v-if="errs[b.position]" role="alert" class="m-0 text-[.82em] text-bad">{{ errs[b.position] }}</p>
        <p v-if="nextPlan(b)" class="m-0 text-[.76em] text-text3">Planned: {{ planLabel(nextPlan(b)!) }}{{ nextPlan(b)!.rest_s ? ` · rest ${nextPlan(b)!.rest_s}s` : '' }}</p>
      </article>
      <button class="btn btn-quiet self-center" @click="addEx"><span class="ms text-[18px]">add</span>Add exercise</button>
      <p class="m-0 text-center text-[.74em] text-text3">Started {{ relDate(a.session.started_at.slice(0, 10)) }} at {{ new Date(a.session.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}</p>
    </ScrollArea>

    <!-- rest timer: from the deadline, so it's right after a reload -->
    <Transition name="rest">
      <div v-if="restLeft > 0" class="rest glass-strong" role="timer" :aria-label="`Rest, ${restLeft} seconds left`">
        <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
          <circle cx="23" cy="23" r="19" class="trk" />
          <circle cx="23" cy="23" r="19" class="arc" :stroke-dasharray="119.4" :stroke-dashoffset="119.4 * (1 - restPct)" />
        </svg>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[.76em] text-text2">Rest</span>
          <span class="text-[1.4em] font-[680] tabular-nums">{{ fmtDuration(restLeft) }}</span>
        </div>
        <button class="chip" aria-label="15 seconds less" @click="fit.startRest(Math.max(5, restLeft - 15))">−15</button>
        <button class="chip" aria-label="15 seconds more" @click="fit.startRest(restLeft + 15)">+15</button>
        <button class="btn btn-quiet" @click="fit.stopRest()">Skip</button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.rt {
  display: flex;
  min-height: 60px;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.rt:hover {
  background: var(--hover);
}
.wh {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--sep);
}
.live,
.on3d {
  color: var(--accent);
  background: var(--accent-soft);
}
.pr {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 8px 6px 8px 12px;
  border-radius: 14px;
  background: color-mix(in oklch, var(--accent) 16%, transparent);
  color: var(--accent);
  font-size: 0.88em;
  font-weight: 600;
  animation: upIn 0.3s var(--ease-spring, ease) both;
}
.ex {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  transition: border-color 0.2s, background-color 0.2s;
}
.ex.cur {
  border-color: color-mix(in oklch, var(--accent) 55%, var(--sep));
  background: color-mix(in oklch, var(--accent) 5%, transparent);
}
.ex.ss {
  border-left: 3px solid var(--accent);
}
.srow {
  display: flex;
  min-height: 34px;
  align-items: center;
  gap: 10px;
  padding: 0 4px;
  font-size: 0.92em;
}
.srow.done {
  animation: settle 0.32s var(--ease-spring, ease) both;
}
.n {
  display: grid;
  width: 24px;
  height: 24px;
  flex: none;
  place-items: center;
  border-radius: 8px;
  background: var(--fill);
  font-size: 0.78em;
  font-weight: 650;
  color: var(--text2);
}
.done .n {
  background: var(--accent-soft);
  color: var(--accent);
}
.next {
  scroll-margin-bottom: 104px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}
.in {
  position: relative;
  display: flex;
  min-width: 0;
  flex: 1;
  max-width: 140px;
}
.in .u {
  position: absolute;
  top: 50%;
  right: 10px;
  transform: translateY(-50%);
  color: var(--text3);
  font-size: 0.8em;
  pointer-events: none;
}
.rest {
  position: absolute;
  right: 12px;
  bottom: 12px;
  left: 12px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 20px;
  margin: 0 auto;
  max-width: 520px;
}
.rest .trk {
  fill: none;
  stroke: var(--sep);
  stroke-width: 4;
}
.rest .arc {
  fill: none;
  stroke: var(--accent);
  stroke-width: 4;
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 23px 23px;
  transition: stroke-dashoffset 0.25s linear;
}
.rest-enter-active,
.rest-leave-active {
  transition: transform 0.28s var(--ease-spring, ease), opacity 0.2s;
}
.rest-enter-from,
.rest-leave-to {
  opacity: 0;
  transform: translateY(16px);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@keyframes settle {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
}
@media (prefers-reduced-motion: reduce) {
  .srow.done,
  .pr {
    animation: none;
  }
  .rest .arc,
  .rest-enter-active,
  .rest-leave-active,
  .ex {
    transition: none;
  }
}
@media (pointer: coarse) {
  input {
    font-size: 16px;
  }
}
</style>
