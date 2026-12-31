<script setup lang="ts">
/**
 * The Learning tab (Learning Studio). Progress lives on Aureon (docs/learning-api.md); every
 * score is computed there from recorded, checked answers. Sections appear as they are built.
 */
import { defineAsyncComponent, onMounted, watch } from 'vue'
import { useUi } from '@/stores/ui'
import { useLearning } from './store'
import { NEEDS_LEARNING } from './api'

const DashboardPanel = defineAsyncComponent(() => import('./panels/DashboardPanel.vue'))
const CoursesPanel = defineAsyncComponent(() => import('./panels/CoursesPanel.vue'))
const HistoryPanel = defineAsyncComponent(() => import('./panels/HistoryPanel.vue'))
const MentorPanel = defineAsyncComponent(() => import('./panels/MentorPanel.vue'))
const PlaygroundPanel = defineAsyncComponent(() => import('./panels/PlaygroundPanel.vue'))
const PANELS = { dashboard: DashboardPanel, courses: CoursesPanel, playground: PlaygroundPanel, mentor: MentorPanel, history: HistoryPanel }

const ui = useUi()
const L = useLearning()
onMounted(() => ui.tab === 'learning' && void L.init())
watch(
  () => ui.tab,
  (t) => t === 'learning' && void L.init(),
)
</script>

<template>
  <div v-swipe-tabs="'Learning sections'" class="relative flex h-full min-h-0 flex-col" data-learning>
    <div v-if="!L.available" class="grid h-full place-items-center p-6 text-center">
      <div class="flex max-w-[380px] flex-col items-center gap-2">
        <span class="ms text-[44px] text-text3">school</span>
        <p class="m-0 font-[650]">Learning keeps your progress on Aureon</p>
        <p class="m-0 text-[.88em] text-text2">This prototype build has no Aureon, so there is nothing to show here and nothing is simulated.</p>
      </div>
    </div>
    <div v-else-if="L.server.missing" class="grid h-full place-items-center p-6 text-center">
      <div class="flex max-w-[420px] flex-col items-center gap-2">
        <span class="ms text-[44px] text-text3">cloud_off</span>
        <p class="m-0 font-[650]">{{ NEEDS_LEARNING }}</p>
        <p class="m-0 text-[.88em] text-text2">Your progress is computed and stored on Aureon, so this tab works once the server has the Learning routes.</p>
        <button class="btn btn-quiet mt-1" @click="L.init(true)">Check again</button>
      </div>
    </div>
    <div v-else-if="!L.ready" class="grid h-full place-items-center" aria-live="polite">
      <p v-if="L.error" role="alert" class="m-0 flex flex-col items-center gap-2 text-center text-[.9em] text-text2">
        {{ L.error }}
        <button class="btn btn-quiet" @click="L.init(true)">Retry</button>
      </p>
      <p v-else class="m-0 flex items-center gap-2 text-[.9em] text-text3"><span class="ms spin">progress_activity</span>Loading your progress…</p>
    </div>
    <KeepAlive v-else><component :is="PANELS[L.section]" /></KeepAlive>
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
