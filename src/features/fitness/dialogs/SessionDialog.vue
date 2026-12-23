<script setup lang="ts">
/**
 * A finished workout: every set by exercise, compared with the time before; edit the name, notes,
 * times and sets, or delete it. Records recompute from what remains. Optional AI review (only when
 * you've turned that workflow on).
 */
import { computed, onMounted, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { fmtDate } from '@/lib/date'
import { useFitness } from '../store'
import { fitnessApi, FitnessError } from '../api'
import { checkSet, elapsedSeconds, fmtDuration, fmtWeight, fromKg, previousFor, volumeOf } from '../engine'
import type { SessionDetail, WorkoutSet } from '../types'

const props = defineProps<{ id: string }>()
const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const d = ref<SessionDetail | null>(null)
const err = ref('')
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const f = reactive({ name: '', notes: '', start: '', end: '' })
onMounted(async () => {
  try {
    d.value = await fitnessApi.session(props.id)
    Object.assign(f, { name: d.value.name, notes: d.value.notes, start: local(d.value.started_at), end: local(d.value.ended_at) })
  } catch (e) {
    err.value = (e as Error).message
  }
})
const groups = computed(() => {
  if (!d.value) return []
  const by = new Map<number, WorkoutSet[]>()
  for (const st of d.value.sets) by.set(st.exercise_position, [...(by.get(st.exercise_position) ?? []), st])
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([pos, sets]) => ({ pos, ref: sets[0].exercise_ref, name: sets[0].exercise_name, sets: sets.sort((a, b) => a.set_index - b.set_index), prev: previousFor(d.value!.previous, sets[0].exercise_ref) }))
})
/** start a new workout with this one's routine (if it still exists) or its exercises */
async function again() {
  const x = d.value
  if (!x) return
  const rid = x.routine_id && fit.routine(x.routine_id) ? x.routine_id : null
  const ok = await fit.startWorkout(rid ? { routineId: rid } : { name: x.name, exercises: [...x.sets].sort((a, b) => a.exercise_position - b.exercise_position || a.set_index - b.set_index).map((st) => st.exercise_ref) })
  if (ok) ui.close('fitSession')
}
const label = (st: WorkoutSet) => [st.reps != null ? String(st.reps) : '', st.weight_kg != null ? '× ' + fmtWeight(st.weight_kg, unit.value) : '', st.duration_s ? fmtDuration(st.duration_s) : ''].filter(Boolean).join(' ') || '—'
const dirty = computed(() => d.value && (f.name !== d.value.name || f.notes !== d.value.notes || f.start !== local(d.value.started_at) || f.end !== local(d.value.ended_at)))
async function saveMeta() {
  if (!d.value) return
  if (f.end && f.start && f.end < f.start) return void (err.value = 'The end is before the start')
  const x = await fit.editSession(d.value, { name: f.name.trim() || d.value.name, notes: f.notes, started_at: new Date(f.start).toISOString(), ...(f.end ? { ended_at: new Date(f.end).toISOString() } : {}) })
  if (x) {
    d.value = { ...d.value, ...x }
    ui.toast('Workout updated', 'edit')
  }
}
const editing = ref<{ id: WorkoutSet['id']; reps: string; kg: string } | null>(null)
async function saveSet(st: WorkoutSet) {
  const e = editing.value
  if (!e || !d.value) return
  const c = checkSet({ reps: e.reps, kg: e.kg, seconds: String(st.duration_s ?? '') }, fit.trackingOf(st.exercise_ref), unit.value)
  if (!c.ok) return void (err.value = c.error)
  editing.value = null
  try {
    const x = await fitnessApi.updateSet(d.value.id, st.id, { reps: c.reps, weight_kg: c.weight_kg })
    d.value.sets = d.value.sets.map((y) => (y.id === x.id ? x : y))
    void fit.refreshProgress()
  } catch (e2) {
    err.value = (e2 as Error).message
  }
}
async function delSet(st: WorkoutSet) {
  if (!d.value) return
  try {
    await fitnessApi.deleteSet(d.value.id, st.id)
    d.value.sets = d.value.sets.filter((y) => y.id !== st.id)
    void fit.refreshProgress()
  } catch (e) {
    err.value = (e as Error).message
  }
}
const confirmDel = ref(false)
async function delSession() {
  if (!d.value) return
  await fit.deleteSession(d.value)
  ui.close('fitSession')
}
/* optional AI review */
const aiOn = computed(() => !!fit.aiPrefs?.enabled_globally && !!fit.aiPrefs?.consent_external_ai && !!fit.aiPrefs?.workflows.session_review)
const review = ref<{ summary: string; highlights: string[]; next_time: string[] } | null>(null)
const reviewInfo = ref('')
const reviewing = ref(false)
async function runReview() {
  if (!d.value) return
  reviewing.value = true
  try {
    const r = await fitnessApi.ai<{ summary: string; highlights: string[]; next_time: string[] }>('session_review', { session_id: d.value.id })
    review.value = r.result
    reviewInfo.value = `${r.invocation.model} · ${r.invocation.input_tokens + r.invocation.output_tokens} tokens · $${Number(r.invocation.cost_usd).toFixed(4)}`
  } catch (e) {
    err.value = e instanceof FitnessError ? e.message : String(e)
  } finally {
    reviewing.value = false
  }
}
</script>

<template>
  <GlassDialog name="fitSession" :label="d?.name ?? 'Workout'" :title="d?.name ?? 'Workout'" :subtitle="d ? `${fmtDate(d.started_at.slice(0, 10))} · ${fmtDuration(elapsedSeconds(d, Date.now()))} · ${d.sets.filter((x) => x.completed).length} sets · ${fmtWeight(volumeOf(d.sets), unit)} volume` : ''" icon="history" size="M" tall>
    <p v-if="!d && !err" class="m-0 py-8 text-center text-text3">Loading…</p>
    <template v-if="d">
      <section class="flex flex-col gap-3">
        <div v-for="g in groups" :key="g.pos" class="grp">
          <button class="border-0 bg-transparent p-0 text-left font-[650] text-text" @click="ui.open('fitExercise', { exRef: g.ref })">{{ g.name }}</button>
          <div v-for="(st, k) in g.sets" :key="st.id" class="flex min-h-[36px] items-center gap-2 text-[.92em]">
            <span class="n">{{ st.set_type === 'warmup' ? 'W' : st.set_type === 'drop' ? '↓' : k + 1 }}</span>
            <template v-if="editing?.id === st.id">
              <input v-model="editing.reps" class="field !h-8 !w-20" inputmode="numeric" aria-label="Reps" />
              <input v-if="fit.trackingOf(st.exercise_ref).startsWith('weight')" v-model="editing.kg" class="field !h-8 !w-24" inputmode="decimal" :aria-label="`Weight (${unit})`" />
              <button class="chip" @click="saveSet(st)">Save</button>
              <button class="chip" @click="editing = null">Cancel</button>
            </template>
            <template v-else>
              <span class="flex-1 tabular-nums">{{ label(st) }}</span>
              <span v-if="g.prev[k]" class="text-[.78em] text-text3">last {{ label(g.prev[k]) }}</span>
              <button class="icon-btn !h-8 !w-8" :aria-label="`Edit set ${k + 1}`" @click="editing = { id: st.id, reps: String(st.reps ?? ''), kg: st.weight_kg == null ? '' : String(fromKg(st.weight_kg, unit)) }"><span class="ms text-[17px]">edit</span></button>
              <button class="icon-btn !h-8 !w-8" :aria-label="`Delete set ${k + 1}`" @click="delSet(st)"><span class="ms text-[17px]">delete</span></button>
            </template>
          </div>
        </div>
        <p v-if="!groups.length" class="m-0 text-[.88em] text-text3">No sets in this workout.</p>
      </section>

      <section class="flex flex-col gap-3 rounded-r2 border border-sep p-3">
        <label class="flex flex-col gap-1.5"><span class="label">Name</span><input v-model="f.name" class="field" maxlength="120" autocomplete="off" /></label>
        <div class="grid grid-cols-2 gap-3">
          <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Started</span><input v-model="f.start" type="datetime-local" class="field" /></label>
          <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Ended</span><input v-model="f.end" type="datetime-local" class="field" /></label>
        </div>
        <label class="flex flex-col gap-1.5"><span class="label">Notes</span><textarea v-model="f.notes" rows="2" maxlength="4000" class="field !h-auto py-2.5 leading-normal" /></label>
        <button class="btn btn-quiet self-start" :disabled="!dirty" @click="saveMeta">Save changes</button>
      </section>

      <section v-if="aiOn" class="flex flex-col gap-2 rounded-r2 border border-sep p-3">
        <div class="flex items-center gap-2">
          <span class="label flex-1">AI review (optional)</span>
          <button class="chip" :disabled="reviewing" @click="runReview"><span class="ms text-[15px]">auto_awesome</span>{{ reviewing ? 'Reviewing…' : 'Review this workout' }}</button>
        </div>
        <template v-if="review">
          <p class="m-0 text-[.9em] leading-relaxed">{{ review.summary }}</p>
          <ul v-if="review.highlights.length" class="m-0 pl-5 text-[.86em]"><li v-for="h in review.highlights" :key="h">{{ h }}</li></ul>
          <ul v-if="review.next_time.length" class="m-0 pl-5 text-[.86em] text-text2"><li v-for="h in review.next_time" :key="h">Next time: {{ h }}</li></ul>
          <span class="text-[.74em] text-text3">A suggestion from Aureon’s Fitness AI ({{ reviewInfo }}). Nothing was changed.</span>
        </template>
      </section>
    </template>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template v-if="d" #footer="{ close }">
      <div class="flex gap-2">
        <template v-if="confirmDel">
          <button class="btn btn-danger" @click="delSession">Delete workout</button>
          <button class="btn btn-quiet" @click="confirmDel = false">Keep</button>
        </template>
        <button v-else class="btn btn-quiet text-bad" @click="confirmDel = true"><span class="ms text-[18px]">delete</span>Delete</button>
      </div>
      <button v-if="d && d.status === 'completed' && d.sets.length && !fit.active" class="btn btn-quiet" @click="again"><span class="ms text-[18px]">replay</span>Do again</button>
      <button class="btn btn-quiet" @click="close">Done</button>
    </template>
  </GlassDialog>
</template>

<style scoped>
.grp {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--sep);
}
.n {
  display: grid;
  width: 24px;
  height: 24px;
  flex: none;
  place-items: center;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.78em;
  font-weight: 650;
}
</style>
