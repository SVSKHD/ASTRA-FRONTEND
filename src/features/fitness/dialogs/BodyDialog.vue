<script setup lang="ts">
/** Log bodyweight or a body measurement (stored in kg / cm; shown in your units). */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useFitness } from '../store'
import { BODY_KINDS, BODY_LABEL } from '../body'
import { toKg } from '../engine'
import type { BodyKind } from '../types'

const props = withDefaults(defineProps<{ kind?: BodyKind }>(), { kind: 'bodyweight' })
const ui = useUi()
const s = useSettings()
const fit = useFitness()
const now = new Date()
const f = reactive({ kind: props.kind as BodyKind, value: '', day: fit.todayIso(), time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), note: '' })
const unitLabel = computed(() => (f.kind === 'bodyweight' ? s.s.fitnessUnit : f.kind === 'body_fat_pct' ? '%' : s.s.fitnessLength))
const err = ref('')
async function save() {
  err.value = ''
  const v = Number(f.value.replace(',', '.'))
  if (!f.value.trim() || !Number.isFinite(v) || v <= 0) return void (err.value = 'Enter a number above zero')
  if (f.kind === 'body_fat_pct' && v > 75) return void (err.value = 'Body fat is a percentage (under 75)')
  const value = f.kind === 'bodyweight' ? toKg(v, s.s.fitnessUnit) : f.kind === 'body_fat_pct' ? v : s.s.fitnessLength === 'in' ? Math.round(v * 2.54 * 10) / 10 : v
  if (f.kind === 'bodyweight' && (value < 20 || value > 400)) return void (err.value = 'That bodyweight looks off; check the unit')
  const m = await fit.addBody({ kind: f.kind, value, unit: f.kind === 'bodyweight' ? 'kg' : f.kind === 'body_fat_pct' ? 'pct' : 'cm', measured_at: new Date(`${f.day}T${f.time || '08:00'}:00`).toISOString(), source: 'manual', note: f.note })
  if (m) ui.close('fitBody')
}
</script>

<template>
  <GlassDialog name="fitBody" label="Log a measurement" icon="monitor_weight" size="S">
    <div class="flex flex-col gap-1.5"><span class="label">What</span><MenuSelect v-model="f.kind" label="Measurement" :options="BODY_KINDS.map((k) => ({ value: k, label: BODY_LABEL[k] }))" /></div>
    <label class="flex flex-col gap-1.5">
      <span class="label">Value ({{ unitLabel }})</span>
      <input v-model="f.value" inputmode="decimal" class="field" autocomplete="off" @keydown.enter.prevent="save" />
    </label>
    <div class="grid grid-cols-2 gap-3">
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Day</span><input v-model="f.day" type="date" class="field" /></label>
      <label class="flex min-w-0 flex-col gap-1.5"><span class="label">Time</span><input v-model="f.time" type="time" class="field" /></label>
    </div>
    <label class="flex flex-col gap-1.5"><span class="label">Note</span><input v-model="f.note" class="field" maxlength="500" autocomplete="off" placeholder="Optional" /></label>
    <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    <template #footer="{ close }">
      <span />
      <div class="flex gap-2"><button class="btn btn-quiet" @click="close">Cancel</button><button class="btn btn-primary" @click="save">Save</button></div>
    </template>
  </GlassDialog>
</template>
