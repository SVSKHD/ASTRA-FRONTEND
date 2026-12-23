<script setup lang="ts">
/**
 * Routine editor: exercises in order with sets, reps (range), weight, time, rest, set type,
 * drop-set steps and supersets (consecutive exercises sharing a letter run back to back).
 */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useFitness } from '../store'
import { fromKg, toKg } from '../engine'
import type { Routine, RoutineItem, RoutineKind, SetType } from '../types'

const props = withDefaults(defineProps<{ id?: string; seed?: string[] }>(), { id: '', seed: () => [] })
const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const orig = computed(() => (props.id ? fit.routines.find((r) => r.id === props.id) ?? null : null))
const newItem = (ref: string, position: number): RoutineItem => {
  const t = fit.trackingOf(ref)
  return { exercise_ref: ref, position, group_key: null, set_type: 'normal', sets: 3, reps_min: t === 'duration' ? null : 8, reps_max: t === 'duration' ? null : 12, weight_kg: null, duration_s: t === 'duration' ? 30 : null, rest_s: s.s.fitnessRest, drop_sets: [], notes: '' }
}
const f = reactive({
  name: orig.value?.name ?? '',
  kind: (orig.value?.kind ?? 'custom') as RoutineKind,
  notes: orig.value?.notes ?? '',
  items: (orig.value?.items ?? props.seed.map((r, i) => newItem(r, i))).map((x) => ({ ...x, drop_sets: [...(x.drop_sets ?? [])] })).sort((a, b) => a.position - b.position),
})
const err = ref('')
const saving = ref(false)
const KINDS = [
  { value: 'custom', label: 'Custom' }, { value: 'push', label: 'Push' }, { value: 'pull', label: 'Pull' }, { value: 'legs', label: 'Legs' },
  { value: 'upper', label: 'Upper body' }, { value: 'lower', label: 'Lower body' }, { value: 'full_body', label: 'Full body' },
]
const SET_TYPES = [
  { value: 'normal', label: 'Working sets' }, { value: 'warmup', label: 'Warm-up sets' }, { value: 'failure', label: 'To failure' },
]
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
const wIn = (kg: number | null) => (kg == null ? '' : String(fromKg(kg, unit.value)))
function setW(it: RoutineItem, v: string) {
  const n = num(v)
  it.weight_kg = n == null || !Number.isFinite(n) ? null : toKg(n, unit.value)
}
function add() {
  ui.open('fitPick', {
    title: 'Add exercises',
    multi: true,
    onPick: (refs: string[]) => {
      const start = f.items.length
      f.items.push(...refs.map((r, i) => newItem(r, start + i)))
    },
  })
}
function move(i: number, d: number) {
  const j = i + d
  if (j < 0 || j >= f.items.length) return
  const a = f.items.slice()
  ;[a[i], a[j]] = [a[j], a[i]]
  f.items = a
}
const letters = 'ABCDEFGHIJ'
/** superset this exercise with the next one (they share a letter); tap again to split */
function toggleSuperset(i: number) {
  const a = f.items[i]
  const b = f.items[i + 1]
  if (!b) return
  if (a.group_key && a.group_key === b.group_key) {
    b.group_key = null
    if (!f.items.some((x, k) => k !== i && x.group_key === a.group_key)) a.group_key = null
    return
  }
  const used = new Set(f.items.map((x) => x.group_key).filter(Boolean))
  const key = a.group_key ?? [...letters].find((l) => !used.has(l)) ?? 'Z'
  a.group_key = key
  b.group_key = key
}
async function save() {
  err.value = ''
  if (!f.name.trim()) return void (err.value = 'Give the routine a name')
  if (!f.items.length) return void (err.value = 'Add at least one exercise')
  if (f.items.length > 60) return void (err.value = 'A routine can hold up to 60 exercises')
  for (const it of f.items) {
    if (!(it.sets >= 1 && it.sets <= 20)) return void (err.value = `${fit.nameOf(it.exercise_ref)}: sets must be 1 to 20`)
    if (it.reps_min != null && it.reps_max != null && it.reps_max < it.reps_min) return void (err.value = `${fit.nameOf(it.exercise_ref)}: the rep range is backwards`)
  }
  saving.value = true
  const body: Partial<Routine> = { ...(orig.value ?? {}), name: f.name.trim(), kind: f.kind, notes: f.notes, items: f.items.map((it, i) => ({ ...it, position: i })) }
  const r = await fit.saveRoutine(body)
  saving.value = false
  if (r) ui.close('fitRoutine')
}
</script>

<template>
  <GlassDialog name="fitRoutine" :label="orig ? 'Edit routine' : 'New routine'" icon="list_alt" size="M" tall>
    <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
      <label class="flex flex-col gap-1.5">
        <span class="label">Name</span>
        <input v-model="f.name" class="field" maxlength="120" autocomplete="off" placeholder="Push day" />
      </label>
      <div class="flex flex-col gap-1.5">
        <span class="label">Kind</span>
        <MenuSelect v-model="f.kind" label="Kind" :options="KINDS" />
      </div>
    </div>
    <label class="flex flex-col gap-1.5">
      <span class="label">Notes</span>
      <textarea v-model="f.notes" rows="2" maxlength="4000" class="field !h-auto py-2.5 leading-normal" placeholder="Optional" />
    </label>

    <ol class="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Exercises">
      <li v-for="(it, i) in f.items" :key="i" class="item" :class="{ ss: it.group_key }">
        <div class="flex items-center gap-2">
          <span v-if="it.group_key" class="chip cursor-default !h-6 !px-2 text-accent" :aria-label="`Superset ${it.group_key}`">{{ it.group_key }}</span>
          <button class="min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left font-[650] text-text" @click="ui.open('fitExercise', { exRef: it.exercise_ref })">{{ i + 1 }}. {{ fit.nameOf(it.exercise_ref) }}</button>
          <button class="icon-btn" :disabled="i === 0" :aria-label="`Move ${fit.nameOf(it.exercise_ref)} up`" @click="move(i, -1)"><span class="ms text-[19px]">arrow_upward</span></button>
          <button class="icon-btn" :disabled="i === f.items.length - 1" :aria-label="`Move ${fit.nameOf(it.exercise_ref)} down`" @click="move(i, 1)"><span class="ms text-[19px]">arrow_downward</span></button>
          <button class="icon-btn" :aria-label="`Remove ${fit.nameOf(it.exercise_ref)}`" @click="f.items.splice(i, 1)"><span class="ms text-[19px]">close</span></button>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <label class="fl"><span class="label">Sets</span><input v-model.number="it.sets" type="number" min="1" max="20" inputmode="numeric" class="field" /></label>
          <template v-if="fit.trackingOf(it.exercise_ref) !== 'duration'">
            <label class="fl"><span class="label">Reps from</span><input :value="it.reps_min ?? ''" type="number" min="0" max="1000" inputmode="numeric" class="field" @input="it.reps_min = num(($event.target as HTMLInputElement).value)" /></label>
            <label class="fl"><span class="label">to</span><input :value="it.reps_max ?? ''" type="number" min="0" max="1000" inputmode="numeric" class="field" @input="it.reps_max = num(($event.target as HTMLInputElement).value)" /></label>
          </template>
          <label v-else class="fl"><span class="label">Seconds</span><input :value="it.duration_s ?? ''" type="number" min="1" inputmode="numeric" class="field" @input="it.duration_s = num(($event.target as HTMLInputElement).value)" /></label>
          <label v-if="fit.trackingOf(it.exercise_ref).startsWith('weight')" class="fl"><span class="label">Weight ({{ unit }})</span><input :value="wIn(it.weight_kg)" inputmode="decimal" class="field" placeholder="—" @input="setW(it, ($event.target as HTMLInputElement).value)" /></label>
          <label class="fl"><span class="label">Rest (s)</span><input :value="it.rest_s ?? ''" type="number" min="0" max="900" inputmode="numeric" class="field" @input="it.rest_s = num(($event.target as HTMLInputElement).value)" /></label>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <MenuSelect :model-value="it.set_type" variant="chip" label="Set type" :options="SET_TYPES" @update:model-value="(v) => (it.set_type = v as SetType)" />
          <button v-if="i < f.items.length - 1" class="chip" :aria-pressed="!!it.group_key && it.group_key === f.items[i + 1].group_key" @click="toggleSuperset(i)">
            <span class="ms text-[15px]">link</span>{{ it.group_key && it.group_key === f.items[i + 1].group_key ? 'Superset with next · on' : 'Superset with next' }}
          </button>
          <button v-if="fit.trackingOf(it.exercise_ref).startsWith('weight')" class="chip" @click="it.drop_sets.push({ weight_pct: 80, reps: 8 })"><span class="ms text-[15px]">trending_down</span>Add drop set</button>
        </div>
        <div v-for="(d, k) in it.drop_sets" :key="k" class="flex flex-wrap items-center gap-2 pl-2 text-[.86em]">
          <span class="ms text-[16px] text-text3">subdirectory_arrow_right</span>Drop to
          <input :value="d.weight_pct ?? ''" type="number" min="10" max="99" inputmode="numeric" class="field !h-8 !w-16" aria-label="Drop weight, percent" @input="d.weight_pct = num(($event.target as HTMLInputElement).value) ?? undefined" />% for
          <input v-model.number="d.reps" type="number" min="1" max="100" inputmode="numeric" class="field !h-8 !w-16" aria-label="Drop reps" />reps
          <button class="icon-btn" aria-label="Remove drop set" @click="it.drop_sets.splice(k, 1)"><span class="ms text-[17px]">close</span></button>
        </div>
      </li>
    </ol>
    <button class="btn btn-quiet self-start" @click="add"><span class="ms text-[18px]">add</span>Add exercises</button>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>

    <template #footer="{ close }">
      <button v-if="orig" class="btn btn-quiet text-bad" @click="(fit.deleteRoutine(orig.id), close())"><span class="ms text-[18px]">delete</span>Delete</button>
      <span v-else />
      <div class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="saving" @click="save">{{ saving ? 'Saving…' : 'Save' }}</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.item {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.item.ss {
  border-left: 3px solid var(--accent);
}
.fl {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
}
@media (pointer: coarse) {
  input,
  textarea {
    font-size: 16px;
  }
}
</style>
