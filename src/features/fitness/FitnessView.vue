<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useWorkspaceSync } from '@/stores/workspaceSync'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useFitnessUi } from './store'
import { filterExercises, makeSet, remainingSeconds, sessionStats, type Exercise, type Routine, type WorkoutSession, type WorkoutSet } from './model'
import rawCatalogue from './exercises.json'

const catalogue: Exercise[] = rawCatalogue
const byId = new Map(catalogue.map(e => [e.id, e]))
const ui = useUi()
const auth = useAuth()
const fitness = useFitnessUi()
const ws = useWorkspace()
const sync = useWorkspaceSync()
const query = ref('')
const muscle = ref('')
const equipment = ref('')
const category = ref('')
const selectedId = ref('')
const viewport = ref<HTMLElement | null>(null)
watch([selectedId, () => fitness.view], async () => { await nextTick(); if (viewport.value) viewport.value.scrollTop = 0 })
const pageSize = 36
const limit = ref(pageSize)
const selected = computed(() => byId.get(selectedId.value))
const exerciseName = (id: string) => byId.get(id)?.name ?? id
const label = (v: string) => v.charAt(0).toUpperCase() + v.slice(1)
const choices = (values: string[], all: string) => [{ value: '', label: all }, ...Array.from(new Set(values)).sort().map(v => ({ value: v, label: label(v) }))]
const muscles = choices(catalogue.flatMap(e => [...e.primaryMuscles, ...e.secondaryMuscles]), 'All muscles')
const equipmentChoices = choices(catalogue.map(e => e.equipment), 'All equipment')
const categories = choices(catalogue.map(e => e.category), 'All categories')
const results = computed(() => filterExercises(catalogue, { query: query.value, muscle: muscle.value, equipment: equipment.value, category: category.value }))
watch([query, muscle, equipment, category], () => { limit.value = pageSize; selectedId.value = '' })

const name = ref('')
const exerciseIds = ref<string[]>([])
const routineId = ref('')
const routines = computed(() => ws.fitness.filter((r): r is Routine => r.kind === 'routine'))
const history = computed(() => ws.fitness.filter((r): r is WorkoutSession => r.kind === 'session').slice().sort((a, b) => b.finished.localeCompare(a.finished)))
const stats = computed(() => sessionStats(history.value))
const canSave = computed(() => auth.signedIn && (!sync.live || sync.state === 'ready'))
const storageLabel = computed(() => !sync.live ? 'Mock mode · this session only' : sync.state !== 'ready' ? 'Workspace storage unavailable or loading' : sync.pending || sync.error ? 'Workspace sync pending' : 'Aureon workspace storage')
const started = ref('')
const logged = ref<WorkoutSet[]>([])
const currentExercise = ref('')
const reps = ref('')
const kg = ref('')
const seconds = ref('')
const validation = ref('')
const deadline = ref<number | null>(null)
const now = ref(Date.now())
const rest = computed(() => remainingSeconds(deadline.value, now.value))
const expandedHistory = ref('')
const confirmDiscard = ref(false)
const confirmDelete = ref('')
let timer: ReturnType<typeof setInterval> | undefined
const id = () => globalThis.crypto.randomUUID()
const icon = (e: Exercise) => e.category === 'cardio' ? 'directions_run' : e.category === 'stretching' ? 'self_improvement' : 'fitness_center'

function addExercise(exerciseId: string) {
  if (started.value || exerciseIds.value.includes(exerciseId)) return
  exerciseIds.value = [...exerciseIds.value, exerciseId]
  ui.toast('Added to workout')
}
function clearDraft() {
  name.value = ''
  exerciseIds.value = []
  routineId.value = ''
  started.value = ''
  logged.value = []
  currentExercise.value = ''
  reps.value = ''
  kg.value = ''
  seconds.value = ''
  stopRest()
  validation.value = ''
  confirmDiscard.value = false
}
function clearAccount() {
  clearDraft()
  expandedHistory.value = ''
  confirmDelete.value = ''
  selectedId.value = ''
  fitness.view = 'library'
}
watch(() => auth.ph, phase => { if (phase === 'out') clearAccount() })
watch(() => auth.user.email, (next, previous) => { if (next !== previous) clearAccount() })

function saveRoutine() {
  if (!canSave.value || started.value || !name.value.trim() || !exerciseIds.value.length) return
  const record: Routine = { id: routineId.value || id(), kind: 'routine', name: name.value.trim(), exerciseIds: [...exerciseIds.value], updated: new Date().toISOString() }
  routineId.value = record.id
  ws.fitness = [...ws.fitness.filter(r => r.id !== record.id), record]
  ui.toast(sync.live ? 'Routine queued for sync' : 'Routine added in mock mode')
}
function loadRoutine(r: Routine) {
  if (started.value) return
  clearDraft()
  name.value = r.name
  routineId.value = r.id
  exerciseIds.value = [...r.exerciseIds]
  fitness.view = 'workout'
}
function removeRecord(recordId: string) {
  if (!canSave.value || confirmDelete.value !== recordId) return
  ws.fitness = ws.fitness.filter(r => r.id !== recordId)
  if (routineId.value === recordId) routineId.value = ''
  confirmDelete.value = ''
  ui.toast(sync.live ? 'Removal queued for sync' : 'Removed in mock mode')
}
function begin() {
  if (started.value || !exerciseIds.value.length) return
  started.value = new Date().toISOString()
  currentExercise.value = exerciseIds.value[0]
  logged.value = []
}
function logSet() {
  if (!started.value || !exerciseIds.value.includes(currentExercise.value)) return
  const set = makeSet(currentExercise.value, reps.value, kg.value, seconds.value, id())
  if (!set) {
    validation.value = 'Enter positive whole reps or seconds. Weight (kg) must be non-negative and requires reps.'
    return
  }
  logged.value = [...logged.value, set]
  validation.value = ''
  reps.value = ''
  kg.value = ''
  seconds.value = ''
}
function stopRest() {
  deadline.value = null
  clearInterval(timer)
  timer = undefined
}
function startRest(duration: number) {
  stopRest()
  now.value = Date.now()
  deadline.value = now.value + duration * 1000
  timer = setInterval(() => {
    now.value = Date.now()
    if (!rest.value) stopRest()
  }, 250)
}
function finish() {
  if (!started.value || !logged.value.length || !canSave.value) return
  const session: WorkoutSession = { id: id(), kind: 'session', name: name.value.trim() || 'Workout', started: started.value, finished: new Date().toISOString(), sets: [...logged.value] }
  ws.fitness = [...ws.fitness, session]
  clearDraft()
  fitness.view = 'history'
  ui.toast(sync.live ? 'Workout queued for sync' : 'Workout logged in mock mode')
}
const describeSet = (s: WorkoutSet) => [s.reps !== null ? s.reps + ' reps' : '', s.kg !== null ? s.kg + ' kg' : '', s.seconds !== null ? s.seconds + ' sec' : ''].filter(Boolean).join(' · ')
const formatDate = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const mmss = (n: number) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
onBeforeUnmount(stopRest)
</script>

<template>
  <div ref="viewport" class="h-full overflow-y-auto" data-no-writing>
    <div class="mx-auto max-w-[1080px] min-w-0 p-3 sm:p-5">
      <template v-if="fitness.view === 'library'">
        <div v-if="selected" class="space-y-4">
          <button class="btn btn-quiet" @click="selectedId = ''"><span class="ms text-xl">arrow_back</span> Exercises</button>
          <div class="glass rounded-r1 p-5">
            <div class="flex flex-wrap items-start gap-4">
              <div class="grid h-[68px] w-[68px] flex-none place-items-center rounded-r2 bg-accent-soft text-accent"><span class="ms text-[36px]">{{ icon(selected) }}</span></div>
              <div class="min-w-0 flex-1">
                <p class="text-[.8em] font-semibold text-text2">{{ label(selected.category) }} · {{ label(selected.level) }}</p>
                <h2 class="mt-1 break-words text-[1.65em] font-bold leading-tight">{{ selected.name }}</h2>
                <p class="mt-2 text-text2">{{ label(selected.equipment) }}</p>
              </div>
            </div>
            <div class="mt-5 grid gap-3 sm:grid-cols-2">
              <div class="rounded-r2 bg-fill p-3">
                <p class="label mb-2">Primary muscles</p>
                <div class="flex flex-wrap gap-1.5"><span v-for="m in selected.primaryMuscles" :key="m" class="rounded-full bg-accent-soft px-3 py-1 text-[.86em] font-medium text-accent">{{ label(m) }}</span></div>
              </div>
              <div class="rounded-r2 bg-fill p-3">
                <p class="label mb-2">Secondary muscles</p>
                <div class="flex flex-wrap gap-1.5"><span v-for="m in selected.secondaryMuscles" :key="m" class="rounded-full bg-hover px-3 py-1 text-[.86em]">{{ label(m) }}</span><span v-if="!selected.secondaryMuscles.length" class="text-[.86em] text-text3">None listed</span></div>
              </div>
            </div>
            <button class="btn btn-primary mt-4 w-full sm:w-auto" :disabled="!!started || exerciseIds.includes(selected.id)" @click="addExercise(selected.id)">
              <span class="ms text-xl">{{ exerciseIds.includes(selected.id) ? 'check' : 'add' }}</span>
              {{ exerciseIds.includes(selected.id) ? 'In current workout' : 'Add to workout' }}
            </button>
          </div>
          <div class="rounded-r2 border border-sep p-4">
            <h3 class="font-semibold">How to perform</h3>
            <p v-if="!selected.instructions.length" class="mt-3 text-text2">Instructions are not available in the source catalogue.</p>
            <ol v-else class="mt-3 list-decimal space-y-3 pl-5 text-[.94em] leading-relaxed text-text2"><li v-for="(step, i) in selected.instructions" :key="i">{{ step }}</li></ol>
            <p class="mt-4 text-[.8em] text-text3">General exercise reference, not a personalized prescription. Stop if a movement causes pain.</p>
          </div>
        </div>

        <template v-else>
          <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 class="text-[1.45em] font-bold tracking-tight">Exercise library</h2><p class="text-[.88em] text-text2">{{ catalogue.length }} exercises</p></div>
            <button class="btn btn-quiet" @click="fitness.view = 'workout'"><span class="ms text-xl">fitness_center</span> Workout<span v-if="exerciseIds.length"> · {{ exerciseIds.length }}</span></button>
          </div>
          <label class="relative block"><span class="ms absolute left-3 top-3 text-xl text-text3">search</span><input v-model="query" class="field pl-10" type="search" aria-label="Search exercises" placeholder="Search exercises, muscles or equipment" autocomplete="off" /></label>
          <div class="my-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3">
            <MenuSelect v-model="muscle" :options="muscles" label="Muscle" />
            <MenuSelect v-model="equipment" :options="equipmentChoices" label="Equipment" />
            <MenuSelect v-model="category" :options="categories" label="Category" />
          </div>
          <div class="mb-3 flex items-center justify-between gap-2 text-[.8em] text-text2"><span>{{ results.length }} matching exercises</span><button v-if="query || muscle || equipment || category" class="chip" @click="query = muscle = equipment = category = ''">Clear filters</button></div>
          <div v-if="!results.length" class="rounded-r2 bg-fill p-8 text-center text-text2">No exercises match these filters.</div>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="e in results.slice(0, limit)" :key="e.id" class="flex min-w-0 items-center gap-2 rounded-r2 border border-sep p-2.5 hover:bg-hover">
              <button class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="selectedId = e.id">
                <span class="grid h-12 w-12 flex-none place-items-center rounded-r3 bg-accent-soft text-accent"><span class="ms text-[26px]">{{ icon(e) }}</span></span>
                <span class="min-w-0"><span class="block break-words font-semibold leading-snug">{{ e.name }}</span><span class="mt-1 block text-[.77em] text-text2">{{ e.primaryMuscles.map(label).join(', ') }} · {{ label(e.equipment) }}</span></span>
              </button>
              <button class="icon-btn flex-none" :aria-label="'Add ' + e.name + ' to workout'" :disabled="!!started || exerciseIds.includes(e.id)" @click="addExercise(e.id)"><span class="ms text-xl">{{ exerciseIds.includes(e.id) ? 'check_circle' : 'add_circle' }}</span></button>
            </div>
          </div>
          <button v-if="limit < results.length" class="btn btn-quiet mx-auto mt-4 flex" @click="limit += pageSize">Show more exercises</button>
          <p class="mt-5 text-[.78em] text-text3">Exercise text: Free Exercise DB (Unlicense). Demonstration images and animations are not included.</p>
        </template>
      </template>

      <template v-else-if="fitness.view === 'workout'">
        <div class="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 class="text-[1.45em] font-bold tracking-tight">{{ started ? 'Active workout' : 'Workout planner' }}</h2><p class="text-[.84em] text-text2">{{ storageLabel }}</p></div><button v-if="!started" class="btn btn-quiet" @click="fitness.view = 'library'"><span class="ms text-xl">add</span> Exercises</button></div>
        <div class="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section class="space-y-3 rounded-r1 border border-sep p-4">
            <label class="block"><span class="label">Workout name</span><input v-model="name" :disabled="!!started" class="field mt-1" maxlength="100" placeholder="Name your routine" /></label>
            <div v-if="!exerciseIds.length" class="rounded-r2 bg-fill p-5 text-center text-text2">Choose exercises from the library to build a workout.</div>
            <div v-for="exerciseId in exerciseIds" :key="exerciseId" class="flex min-w-0 items-center gap-2 rounded-r2 bg-fill p-2.5">
              <button class="min-w-0 flex-1 text-left font-semibold" :disabled="!started" :aria-pressed="started ? currentExercise === exerciseId : undefined" :class="started && currentExercise === exerciseId ? 'text-accent' : ''" @click="currentExercise = exerciseId; validation = ''">{{ exerciseName(exerciseId) }}<span v-if="started" class="ml-2 text-[.78em] font-normal text-text2">{{ logged.filter(s => s.exerciseId === exerciseId).length }} sets</span></button>
              <button v-if="!started" class="icon-btn flex-none" :aria-label="'Remove ' + exerciseName(exerciseId)" @click="exerciseIds = exerciseIds.filter(x => x !== exerciseId)"><span class="ms">close</span></button>
            </div>
            <div v-if="!started" class="flex flex-wrap gap-2">
              <button class="btn btn-quiet flex-1" :disabled="!canSave || !name.trim() || !exerciseIds.length" @click="saveRoutine">Save routine</button>
              <button class="btn btn-primary flex-1" :disabled="!exerciseIds.length" @click="begin">Start workout</button>
              <button v-if="exerciseIds.length || name" class="btn btn-quiet" @click="clearDraft">Clear</button>
            </div>
            <template v-else>
              <div class="rounded-r2 border border-sep p-3">
                <h3 class="mb-3 font-semibold">{{ exerciseName(currentExercise) }}</h3>
                <form class="space-y-3" @submit.prevent="logSet">
                  <div class="grid grid-cols-3 gap-2">
                    <label class="min-w-0"><span class="label">Reps</span><input v-model="reps" class="field mt-1 min-w-0" inputmode="numeric" placeholder="—" /></label>
                    <label class="min-w-0"><span class="label">Weight (kg)</span><input v-model="kg" class="field mt-1 min-w-0" inputmode="decimal" placeholder="—" /></label>
                    <label class="min-w-0"><span class="label">Time (sec)</span><input v-model="seconds" class="field mt-1 min-w-0" inputmode="numeric" placeholder="—" /></label>
                  </div>
                  <p v-if="validation" role="alert" class="text-[.82em] text-bad">{{ validation }}</p>
                  <button class="btn btn-primary w-full" type="submit"><span class="ms text-xl">add</span> Log set</button>
                </form>
              </div>
              <div class="rounded-r2 bg-fill p-3">
                <div class="flex items-center justify-between"><span class="font-semibold">Rest timer</span><span class="text-[1.55em] font-bold tabular-nums text-accent" role="timer">{{ mmss(rest) }}</span></div>
                <div class="mt-2 flex flex-wrap gap-2"><button v-for="duration in [30, 60, 90, 120]" :key="duration" class="chip" @click="startRest(duration)">{{ duration }}s</button><button class="chip" @click="stopRest">Stop</button></div>
              </div>
              <div v-for="set in logged" :key="set.id" class="flex min-w-0 items-center justify-between gap-2 border-b border-sep py-2 text-[.87em]"><div class="min-w-0"><p class="font-semibold">{{ exerciseName(set.exerciseId) }}</p><p class="text-text2">{{ describeSet(set) }}</p></div><button class="icon-btn flex-none" aria-label="Remove logged set" @click="logged = logged.filter(s => s.id !== set.id)"><span class="ms">close</span></button></div>
              <button class="btn btn-primary w-full" :disabled="!canSave || !logged.length" @click="finish">Finish workout · {{ logged.length }} {{ logged.length === 1 ? 'set' : 'sets' }}</button>
              <button v-if="!confirmDiscard" class="btn btn-quiet w-full" @click="confirmDiscard = true">Discard workout</button>
              <div v-else class="flex flex-wrap gap-2"><button class="btn btn-danger flex-1" @click="clearDraft">Discard unsaved workout</button><button class="btn btn-quiet" @click="confirmDiscard = false">Keep</button></div>
            </template>
          </section>
          <section class="min-w-0 rounded-r1 border border-sep p-4">
            <h3 class="mb-3 font-semibold">Saved routines</h3>
            <p v-if="!routines.length" class="text-[.9em] text-text2">Your saved routines will appear here.</p>
            <div v-for="r in routines" :key="r.id" class="mb-2 rounded-r2 bg-fill p-3">
              <div class="flex min-w-0 items-center gap-2"><button class="min-w-0 flex-1 text-left" :disabled="!!started" @click="loadRoutine(r)"><p class="break-words font-semibold">{{ r.name }}</p><p class="text-[.8em] text-text2">{{ r.exerciseIds.length }} exercises</p></button><button class="icon-btn flex-none" :disabled="!canSave || !!started" :aria-label="'Delete ' + r.name" @click="confirmDelete = r.id"><span class="ms">delete</span></button></div>
              <div v-if="confirmDelete === r.id" class="mt-2 flex gap-2"><button class="btn btn-danger" @click="removeRecord(r.id)">Delete routine</button><button class="btn btn-quiet" @click="confirmDelete = ''">Cancel</button></div>
              <p class="mt-2 text-[.8em] text-text2">{{ r.exerciseIds.map(exerciseName).join(' · ') }}</p>
            </div>
          </section>
        </div>
      </template>

      <template v-else>
        <h2 class="text-[1.45em] font-bold tracking-tight">Workout history</h2>
        <p class="mb-4 text-[.84em] text-text2">{{ storageLabel }}</p>
        <div class="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div v-for="item in [{ label: 'Workouts', value: stats.sessions }, { label: 'Sets logged', value: stats.sets }, { label: 'Training minutes', value: stats.minutes }, { label: 'Weight × reps (kg)', value: Math.round(stats.volumeKg * 10) / 10 }]" :key="item.label" class="rounded-r2 bg-fill p-3"><p class="break-words text-[1.6em] font-bold tabular-nums text-accent">{{ item.value.toLocaleString() }}</p><p class="text-[.8em] text-text2">{{ item.label }}</p></div>
        </div>
        <div v-if="!history.length" class="rounded-r2 border border-sep p-6 text-center"><p class="font-semibold">No workouts logged yet</p><button class="btn btn-primary mt-3" @click="fitness.view = 'workout'">Build a workout</button></div>
        <div v-for="s in history" :key="s.id" class="mb-2 rounded-r2 border border-sep p-3">
          <div class="flex items-center gap-2"><button class="min-w-0 flex-1 text-left" :aria-expanded="expandedHistory === s.id" @click="expandedHistory = expandedHistory === s.id ? '' : s.id"><p class="break-words font-semibold">{{ s.name }}</p><p class="text-[.85em] text-text2">{{ formatDate(s.finished) }} · {{ s.sets.length }} sets</p></button><button class="icon-btn flex-none" :disabled="!canSave" :aria-label="'Delete workout ' + s.name" @click="confirmDelete = s.id"><span class="ms">delete</span></button></div>
          <div v-if="expandedHistory === s.id" class="mt-3 space-y-2 border-t border-sep pt-3"><div v-for="set in s.sets" :key="set.id" class="flex justify-between gap-2 text-[.88em]"><span>{{ exerciseName(set.exerciseId) }}</span><span class="shrink-0 text-text2">{{ describeSet(set) }}</span></div></div>
          <div v-if="confirmDelete === s.id" class="mt-2 flex gap-2"><button class="btn btn-danger" @click="removeRecord(s.id)">Delete workout</button><button class="btn btn-quiet" @click="confirmDelete = ''">Cancel</button></div>
        </div>
      </template>
    </div>
  </div>
</template>
