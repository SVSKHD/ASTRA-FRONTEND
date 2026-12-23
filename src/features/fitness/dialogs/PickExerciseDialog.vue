<script setup lang="ts">
/**
 * Pick exercises: for a routine (several), for the current workout (one), or a swap (alternatives
 * that train the same muscles first, then the whole library).
 */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'
import { alternatives, emptyFilters, search, type Filters } from '../catalogue'
import ExerciseFilters from '../ExerciseFilters.vue'
import ExerciseList from '../ExerciseList.vue'

const props = withDefaults(defineProps<{ title?: string; multi?: boolean; swapFor?: string; onPick?: (refs: string[]) => void }>(), { title: 'Add exercises', multi: false, swapFor: '', onPick: undefined })
const ui = useUi()
const fit = useFitness()
const f = reactive<Filters>(emptyFilters())
const filters = computed({ get: () => f, set: (v: Filters) => Object.assign(f, v) })
const picked = ref<string[]>([])
const base = computed(() => fit.item(props.swapFor))
const results = computed(() => {
  const r = search(fit.items, f, fit.favorites).filter((x) => x.ref !== props.swapFor)
  if (!base.value || f.q || f.muscle || f.facet || f.equipment.length) return r
  const alts = alternatives(base.value, fit.items, 12)
  const seen = new Set(alts.map((a) => a.ref))
  return [...alts, ...r.filter((x) => !seen.has(x.ref))]
})
function choose(ref: string) {
  if (!props.multi) return done([ref])
  picked.value = picked.value.includes(ref) ? picked.value.filter((r) => r !== ref) : [...picked.value, ref]
}
function done(refs: string[]) {
  if (!refs.length) return
  ui.close('fitPick')
  props.onPick?.(refs)
}
</script>

<template>
  <GlassDialog name="fitPick" :label="title" :title="title" :subtitle="base ? `Swapping ${base.name} · same-muscle alternatives first` : multi ? 'Tap to select, then Add' : ''" icon="playlist_add" size="M" tall :scroll="false">
    <div class="flex min-h-0 flex-1 flex-col gap-2 px-4 pt-3">
      <ExerciseFilters v-model="filters" :count="results.length" />
      <div class="min-h-0 flex-1 overflow-y-auto pb-4" data-sheet-nodrag>
        <ExerciseList :items="results" :favorites="fit.favorites" :selected="picked" :action="multi ? 'Select' : base ? 'Swap to' : 'Add'" @open="(x) => choose(x.ref)" @favorite="(x) => fit.toggleFavorite(x.ref)" />
      </div>
    </div>
    <template v-if="multi" #footer="{ close }">
      <span class="text-[.84em] text-text2">{{ picked.length ? picked.length + ' selected' : '' }}</span>
      <div class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="!picked.length" @click="done(picked)">Add {{ picked.length || '' }}</button>
      </div>
    </template>
  </GlassDialog>
</template>
