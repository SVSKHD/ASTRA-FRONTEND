<script setup lang="ts">
/** Your own exercise (or a variation of a library one): muscles, equipment, how you track it. */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'
import { EQUIPMENT_LABEL, LEVEL_LABEL, MUSCLE_LABEL } from '../catalogue'
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type Level, type Muscle, type Tracking } from '../types'

const props = withDefaults(defineProps<{ id?: string; basedOn?: string }>(), { id: '', basedOn: '' })
const ui = useUi()
const fit = useFitness()
const orig = computed(() => (props.id ? fit.custom.find((c) => c.id === props.id) ?? null : null))
const base = computed(() => (props.basedOn ? fit.item(props.basedOn) : null))
const f = reactive({
  name: orig.value?.name ?? (base.value ? base.value.name + ' (my variation)' : ''),
  description: orig.value?.description ?? '',
  category: orig.value?.category ?? 'strength',
  level: (orig.value?.level ?? base.value?.level ?? 'beginner') as Level,
  equipment: orig.value?.equipment[0] ?? base.value?.equipment ?? 'body only',
  primary: [...(orig.value?.primary_muscles ?? base.value?.primary ?? [])],
  secondary: [...(orig.value?.secondary_muscles ?? base.value?.secondary ?? [])],
  tracking: (orig.value?.tracking ?? 'weight_reps') as Tracking,
  instructions: (orig.value?.instructions ?? []).join('\n'),
})
const err = ref('')
const CATS = ['strength', 'bodyweight', 'mobility', 'stretching', 'cardio', 'plyometrics', 'other'].map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1) }))
const TRACK = [{ value: 'weight_reps', label: 'Weight × reps' }, { value: 'reps', label: 'Reps only' }, { value: 'duration', label: 'Time' }, { value: 'weight_duration', label: 'Weight × time' }, { value: 'distance_duration', label: 'Distance + time' }]
function muscleMenu(e: MouseEvent, which: 'primary' | 'secondary') {
  ui.openMenu(e, MUSCLES.map((m) => ({ label: MUSCLE_LABEL[m as Muscle], check: f[which].includes(m), run: () => (f[which] = f[which].includes(m) ? f[which].filter((x) => x !== m) : [...f[which], m]) })))
}
async function save() {
  err.value = ''
  if (!f.name.trim()) return void (err.value = 'Name it')
  if (!f.primary.length) return void (err.value = 'Choose at least one main muscle')
  const body: Partial<Exercise> = {
    name: f.name.trim(), description: f.description, category: f.category, level: f.level, equipment: [f.equipment],
    primary_muscles: f.primary, secondary_muscles: f.secondary.filter((m) => !f.primary.includes(m)), tracking: f.tracking,
    instructions: f.instructions.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30), based_on: orig.value?.based_on ?? (props.basedOn || null), mechanic: null, force: null,
  }
  const x = await fit.saveExercise(body, orig.value?.id)
  if (x) ui.close('fitCustom')
}
</script>

<template>
  <GlassDialog name="fitCustom" :label="orig ? 'Edit exercise' : 'New exercise'" icon="edit_note" size="M">
    <label class="flex flex-col gap-1.5"><span class="label">Name</span><input v-model="f.name" class="field" maxlength="120" autocomplete="off" /></label>
    <div class="grid grid-cols-2 gap-3">
      <div class="flex flex-col gap-1.5"><span class="label">Type</span><MenuSelect v-model="f.category" label="Type" :options="CATS" /></div>
      <div class="flex flex-col gap-1.5"><span class="label">Track</span><MenuSelect :model-value="f.tracking" label="Track" :options="TRACK" @update:model-value="(v) => (f.tracking = v as Tracking)" /></div>
      <div class="flex flex-col gap-1.5"><span class="label">Equipment</span><MenuSelect v-model="f.equipment" label="Equipment" :options="EQUIPMENT.map((q) => ({ value: q, label: EQUIPMENT_LABEL[q as Equipment] }))" /></div>
      <div class="flex flex-col gap-1.5"><span class="label">Level</span><MenuSelect :model-value="f.level" label="Level" :options="(['beginner', 'intermediate', 'expert'] as Level[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))" @update:model-value="(v) => (f.level = v as Level)" /></div>
    </div>
    <div class="flex flex-col gap-1.5">
      <span class="label">Main muscles</span>
      <button class="field flex items-center gap-2 text-left" aria-haspopup="menu" @click="muscleMenu($event, 'primary')"><span class="min-w-0 flex-1 truncate" :class="{ 'text-text3': !f.primary.length }">{{ f.primary.map((m) => MUSCLE_LABEL[m as Muscle]).join(', ') || 'Choose…' }}</span><span class="ms text-[18px] text-text3">expand_more</span></button>
    </div>
    <div class="flex flex-col gap-1.5">
      <span class="label">Also works</span>
      <button class="field flex items-center gap-2 text-left" aria-haspopup="menu" @click="muscleMenu($event, 'secondary')"><span class="min-w-0 flex-1 truncate" :class="{ 'text-text3': !f.secondary.length }">{{ f.secondary.map((m) => MUSCLE_LABEL[m as Muscle]).join(', ') || 'Optional' }}</span><span class="ms text-[18px] text-text3">expand_more</span></button>
    </div>
    <label class="flex flex-col gap-1.5"><span class="label">Description</span><textarea v-model="f.description" rows="2" maxlength="4000" class="field !h-auto py-2.5 leading-normal" /></label>
    <label class="flex flex-col gap-1.5"><span class="label">Steps (one per line)</span><textarea v-model="f.instructions" rows="4" class="field !h-auto py-2.5 leading-normal" /></label>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <span />
      <div class="flex gap-2"><button class="btn btn-quiet" @click="close">Cancel</button><button class="btn btn-primary" @click="save">Save</button></div>
    </template>
  </GlassDialog>
</template>
