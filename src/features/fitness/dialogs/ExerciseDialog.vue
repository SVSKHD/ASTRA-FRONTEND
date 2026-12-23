<script setup lang="ts">
/**
 * One exercise: muscles, how to do it, your records and progression (from real sets only),
 * alternatives and variations (deterministic), and add-to-workout / add-to-routine.
 */
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { fmtDate } from '@/lib/date'
import { useFitness } from '../store'
import { alternatives, EQUIPMENT_LABEL, LEVEL_LABEL, loadInstructions, variations } from '../catalogue'
import { fmtDuration, fmtWeight, progression, RECORD_LABEL } from '../engine'
import MuscleMap from '../MuscleMap.vue'
import FitChart from '../FitChart.vue'
import type { Equipment } from '../types'
import { isApproved, movementFor } from '../three/registry'

/** the 3D viewer and three.js load only when a reviewed movement is shown */
const Exercise3DViewer = defineAsyncComponent(() => import('../three/Exercise3DViewer.vue'))

const props = defineProps<{ exRef: string }>()
const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const x = computed(() => fit.item(props.exRef))
const customRow = computed(() => fit.custom.find((c) => (c.ref || 'custom:' + c.id) === props.exRef) ?? null)
const steps = ref<string[] | null>(null)
const hist = computed(() => fit.exerciseHistory[props.exRef] ?? null)
watch(
  () => props.exRef,
  async (r) => {
    steps.value = null
    steps.value = customRow.value ? customRow.value.instructions : await loadInstructions(r)
    if (!fit.exerciseHistory[r]) void fit.loadExerciseHistory(r, 20)
  },
  { immediate: true },
)
const recs = computed(() => fit.records.filter((r) => r.exercise_ref === props.exRef))
const prog = computed(() =>
  progression(hist.value ?? [], props.exRef).map((p) => ({
    label: new Date(p.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    value: unit.value === 'kg' ? p.kg : Math.round((p.kg / 0.45359237) * 10) / 10,
    tip: `${fmtDate(p.at.slice(0, 10))}: top set ${fmtWeight(p.kg, unit.value)} × ${p.reps}`,
  })),
)
const alts = computed(() => (x.value ? alternatives(x.value, fit.items) : []))
const vars = computed(() => (x.value ? variations(x.value, fit.items).filter((v) => !alts.value.some((a) => a.ref === v.ref)) : []))
const recValue = (r: (typeof recs.value)[number]) =>
  r.kind === 'max_weight' ? fmtWeight(r.value, unit.value) + (r.reps ? ` × ${r.reps}` : '') : r.kind === 'max_volume' ? fmtWeight(r.value, unit.value) : r.kind === 'max_duration' ? fmtDuration(r.value) : `${r.value} reps`
const open = (ref: string) => ui.open('fitExercise', { exRef: ref })

const has3d = computed(() => s.s.fitness3d && isApproved(movementFor(props.exRef), s.s.fitness3dReview))
const view = ref<'3d' | 'map'>('3d')
/** the clip changed since its review, or failed to load: back to the muscle map */
const no3d = ref(false)
watch(
  () => props.exRef,
  () => ((no3d.value = false), (view.value = '3d')),
)
const show3d = computed(() => has3d.value && !no3d.value && view.value === '3d')
const on3dUnavailable = (why: string) => {
  if (why !== 'webgl') no3d.value = true // without WebGL the viewer shows still frames instead
}

function addTo(e: MouseEvent) {
  ui.openMenu(e, [
    ...(fit.active ? [{ icon: 'play_arrow', label: 'Add to the current workout', run: () => (fit.addExercise(props.exRef), ui.close('fitExercise'), (fit.section = 'workout'), ui.toast(`${x.value?.name} added to your workout`, 'add')) }] : []),
    ...(fit.active ? [] : [{ icon: 'play_arrow', label: 'Start a workout with it', run: async () => { const a = await fit.startWorkout({ name: x.value?.name ?? 'Workout' }); if (a) fit.addExercise(props.exRef); ui.close('fitExercise') } }]),
    ...(fit.routines.length ? [{ sep: true }, { head: 'Add to a routine' }] : []),
    ...fit.routines.map((r) => ({ icon: 'list_alt', label: r.name, run: () => void fit.appendToRoutine(r, props.exRef) })),
    { sep: true },
    { icon: 'add', label: 'New routine with it', run: () => (ui.close('fitExercise'), ui.open('fitRoutine', { seed: [props.exRef] })) },
  ])
}
</script>

<template>
  <GlassDialog name="fitExercise" :label="x?.name ?? 'Exercise'" :title="x?.name ?? 'Exercise'" :subtitle="x ? `${x.category} · ${LEVEL_LABEL[x.level] ?? x.level} · ${EQUIPMENT_LABEL[x.equipment as Equipment] ?? x.equipment}` : ''" icon="fitness_center" size="M" tall>
    <template #actions>
      <button v-if="x" class="icon-btn" :aria-label="fit.favorites.has(x.ref) ? 'Remove from favorites' : 'Add to favorites'" :aria-pressed="fit.favorites.has(x.ref)" @click="fit.toggleFavorite(x.ref)">
        <span class="ms text-[21px]" :class="fit.favorites.has(x.ref) ? 'ms-fill text-accent' : ''">star</span>
      </button>
    </template>
    <p v-if="!x" class="m-0 py-8 text-center text-text3">This exercise is no longer in the library.</p>
    <template v-else>
      <div v-if="has3d && !no3d" class="flex flex-col gap-2">
        <SegmentedControl v-model="view" :options="[{ k: '3d', l: '3D movement', i: 'view_in_ar' }, { k: 'map', l: 'Muscle map', i: 'accessibility_new' }]" label="Exercise view" small class="self-start" />
        <Exercise3DViewer v-if="show3d" :key="x.ref" :ex-ref="x.ref" :primary="x.primary" :secondary="x.secondary" :name="x.name" @unavailable="on3dUnavailable" />
      </div>
      <div class="flex flex-wrap items-center justify-center gap-5">
        <MuscleMap v-if="!show3d" :primary="x.primary" :secondary="x.secondary" :size="200" />
        <div class="flex min-w-[180px] flex-1 flex-col gap-2">
          <div class="flex flex-wrap gap-1.5">
            <span v-if="x.force" class="chip cursor-default">{{ x.force }}</span>
            <span v-if="x.mechanic" class="chip cursor-default">{{ x.mechanic }}</span>
            <span class="chip cursor-default">{{ fit.trackingOf(x.ref).replace('_', ' + ') }}</span>
            <span v-if="x.custom" class="chip cursor-default">your exercise</span>
          </div>
          <div v-if="recs.length" class="flex flex-col gap-1">
            <span class="label">Your records</span>
            <span v-for="r in recs" :key="r.kind" class="flex items-center gap-1.5 text-[.86em]"><span class="ms text-[16px] text-accent">trophy</span>{{ RECORD_LABEL[r.kind] }} {{ recValue(r) }} <span class="text-text3">· {{ fmtDate(r.achieved_at.slice(0, 10)) }}</span></span>
          </div>
          <span v-else class="text-[.84em] text-text3">No records yet: they come from the sets you log.</span>
        </div>
      </div>

      <section class="flex flex-col gap-1.5">
        <h3 class="label m-0">How to do it</h3>
        <p v-if="customRow?.description" class="m-0 text-[.92em] leading-relaxed">{{ customRow.description }}</p>
        <p v-if="steps === null" class="m-0 text-[.86em] text-text3">Loading…</p>
        <ol v-else-if="steps.length" class="m-0 flex flex-col gap-1.5 pl-5 text-[.92em] leading-relaxed">
          <li v-for="(st, i) in steps" :key="i">{{ st }}</li>
        </ol>
        <p v-else class="m-0 text-[.86em] text-text3">No written instructions for this exercise.</p>
        <p class="m-0 text-[.74em] text-text3">General technique from the exercise database, not personal or medical advice. Stop if anything hurts.</p>
      </section>

      <section class="flex flex-col gap-1.5">
        <h3 class="label m-0">Your progression · heaviest set per workout ({{ unit }})</h3>
        <FitChart kind="line" :zero="false" :points="prog" :height="130" :title="`${x.name}: heaviest set per workout`" :empty="hist === null ? 'Loading…' : 'Log this exercise with a weight to see progression'" />
      </section>

      <section v-if="alts.length" class="flex flex-col gap-1.5">
        <h3 class="label m-0">Alternatives · same muscles</h3>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="a in alts" :key="a.ref" class="chip" @click="open(a.ref)">{{ a.name }}</button>
        </div>
      </section>
      <section v-if="vars.length" class="flex flex-col gap-1.5">
        <h3 class="label m-0">Variations</h3>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="a in vars" :key="a.ref" class="chip" @click="open(a.ref)">{{ a.name }}</button>
        </div>
      </section>
    </template>
    <template v-if="x" #footer="{ close }">
      <div class="flex gap-2">
        <template v-if="customRow">
          <button class="btn btn-quiet" @click="ui.open('fitCustom', { id: customRow.id })"><span class="ms text-[18px]">edit</span>Edit</button>
          <button class="btn btn-quiet text-bad" @click="(fit.deleteExercise(customRow.id), close())"><span class="ms text-[18px]">delete</span>Delete</button>
        </template>
      </div>
      <button class="btn btn-primary" aria-haspopup="menu" @click="addTo"><span class="ms text-[18px]">add</span>Add to…</button>
    </template>
  </GlassDialog>
</template>
