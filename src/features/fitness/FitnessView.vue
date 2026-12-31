<script setup lang="ts">
/**
 * The Fitness tab: Today (dashboard), Library, Plan, Workout, History, Body. Data is the
 * signed-in account's own, on Aureon (docs/fitness-api.md); the catalogue loads on first open.
 */
import { defineAsyncComponent, onMounted, watch } from 'vue'
import { useUi } from '@/stores/ui'
import { useFitness } from './store'
import { NEEDS_FITNESS } from './api'

const TodayPanel = defineAsyncComponent(() => import('./panels/TodayPanel.vue'))
const LibraryPanel = defineAsyncComponent(() => import('./panels/LibraryPanel.vue'))
const PlanPanel = defineAsyncComponent(() => import('./panels/PlanPanel.vue'))
const WorkoutPanel = defineAsyncComponent(() => import('./panels/WorkoutPanel.vue'))
const HistoryPanel = defineAsyncComponent(() => import('./panels/HistoryPanel.vue'))
const BodyPanel = defineAsyncComponent(() => import('./panels/BodyPanel.vue'))
const PANELS = { today: TodayPanel, library: LibraryPanel, plan: PlanPanel, workout: WorkoutPanel, history: HistoryPanel, body: BodyPanel }

const ui = useUi()
const fit = useFitness()
onMounted(() => ui.tab === 'fitness' && void fit.init())
watch(
  () => ui.tab,
  (t) => t === 'fitness' && void fit.init(),
)
</script>

<template>
  <div v-swipe-tabs="'Fitness sections'" class="relative flex h-full min-h-0 flex-col" data-fitness>
    <div v-if="!fit.available" class="grid h-full place-items-center p-6 text-center">
      <div class="flex max-w-[380px] flex-col items-center gap-2">
        <span class="ms text-[44px] text-text3">fitness_center</span>
        <p class="m-0 font-[650]">Fitness keeps your workouts on Aureon</p>
        <p class="m-0 text-[.88em] text-text2">This prototype build has no Aureon, so there is nothing to show here and nothing is simulated.</p>
      </div>
    </div>
    <div v-else-if="fit.server.missing" class="grid h-full place-items-center p-6 text-center">
      <div class="flex max-w-[420px] flex-col items-center gap-2">
        <span class="ms text-[44px] text-text3">cloud_off</span>
        <p class="m-0 font-[650]">{{ NEEDS_FITNESS }}</p>
        <p class="m-0 text-[.88em] text-text2">Your workouts are stored on Aureon, so this tab works once the server has the Fitness routes.</p>
        <button class="btn btn-quiet mt-1" @click="fit.init(true)">Check again</button>
      </div>
    </div>
    <div v-else-if="!fit.ready" class="grid h-full place-items-center" aria-live="polite">
      <p v-if="fit.error" role="alert" class="m-0 flex flex-col items-center gap-2 text-center text-[.9em] text-text2">
        {{ fit.error }}
        <button class="btn btn-quiet" @click="fit.init(true)">Retry</button>
      </p>
      <p v-else class="m-0 flex items-center gap-2 text-[.9em] text-text3"><span class="ms spin">progress_activity</span>Loading your training…</p>
    </div>
    <component :is="PANELS[fit.section]" v-else />
  </div>
</template>

<style scoped>
.spin {
  animation: spin 1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
