<script setup lang="ts">
/** Library: the whole catalogue plus your own exercises; search, filter, favourites, body map. */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'
import { search, MUSCLE_LABEL } from '../catalogue'
import ExerciseFilters from '../ExerciseFilters.vue'
import ExerciseList from '../ExerciseList.vue'
import MuscleMap from '../MuscleMap.vue'
import type { Muscle } from '../types'

const ui = useUi()
const fit = useFitness()
const results = computed(() => search(fit.items, fit.filters, fit.favorites))
const filters = computed({ get: () => fit.filters, set: (v) => Object.assign(fit.filters, v) })
</script>

<template>
  <div class="flex h-full min-h-0 gap-3 p-3 md:p-4">
    <aside class="hidden w-[230px] flex-none flex-col items-center gap-2 lg:flex" aria-label="Pick a muscle">
      <MuscleMap :primary="fit.filters.muscle ? [fit.filters.muscle] : []" :selected="fit.filters.muscle" interactive :size="230" :labels="true" @pick="(m) => (fit.filters.muscle = fit.filters.muscle === m ? '' : m)" />
      <p class="m-0 text-center text-[.78em] text-text3">{{ fit.filters.muscle ? `Showing ${MUSCLE_LABEL[fit.filters.muscle as Muscle]} · tap again to clear` : 'Tap a muscle to filter' }}</p>
    </aside>
    <div class="flex min-w-0 flex-1 flex-col gap-2.5">
      <div class="flex items-start gap-2">
        <ExerciseFilters v-model="filters" class="min-w-0 flex-1" :count="results.length" />
        <button class="btn btn-quiet flex-none max-sm:!px-3" aria-label="New exercise" data-tip="Your own exercise" @click="ui.open('fitCustom', {})"><span class="ms text-[18px]">add</span><span class="max-sm:hidden">New</span></button>
      </div>
      <ScrollArea class="min-h-0 flex-1" content-class="pb-8">
        <p v-if="results.fuzzy" class="m-0 px-1 pb-1 text-[.84em] text-text2" role="status">No exact match. These come close.</p>
        <ExerciseList :items="results" :favorites="fit.favorites" @open="(x) => ui.open('fitExercise', { exRef: x.ref })" @favorite="(x) => fit.toggleFavorite(x.ref)" />
        <p class="m-0 px-2 pt-4 text-center text-[.72em] text-text3">
          Exercise data: free-exercise-db (public domain) · {{ fit.catalogueMeta?.count ?? 0 }} exercises · photos are not included because their copyright is unclear.
        </p>
      </ScrollArea>
    </div>
  </div>
</template>
