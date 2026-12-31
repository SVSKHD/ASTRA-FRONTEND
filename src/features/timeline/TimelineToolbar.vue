<script setup lang="ts">
/** Timeline toolbar: Projects / Activity / Places, then the tools of the one shown. */
import { computed, defineAsyncComponent, watchEffect } from 'vue'
import { useUi } from '@/stores/ui'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import ProjectsToolbar from '@/features/projects/ProjectsToolbar.vue'
import { tabHeader } from '@/components/shell/header'
import ActivityToolbar from './ActivityToolbar.vue'
import { useTimeline } from './store'

const PlacesToolbar = defineAsyncComponent(() => import('@/features/places/PlacesToolbar.vue'))
const tl = useTimeline()
const TITLE = { projects: 'Projects', activity: 'Activity', places: 'Places to Visit' } as const
watchEffect(() => (tabHeader.timeline.title = TITLE[tl.mode]))
const ui = useUi()
const ALL = [
  { k: 'projects' as const, l: 'Projects', i: 'folder_special', tip: 'Projects' },
  { k: 'activity' as const, l: 'Activity', i: 'history', tip: 'All activity' },
  { k: 'places' as const, l: 'Places', i: 'travel_explore', tip: 'Places to visit and trips' },
]
// on narrow phones the labels stay and the icons go, so three sections and their tools fit
const MODES = computed(() => (ui.width < 400 ? ALL.map(({ i: _i, ...o }) => o) : ALL))
</script>

<template>
  <SegmentedControl v-model="tl.mode" :options="MODES" label="Timeline sections" small class="flex-none" />
  <ProjectsToolbar v-if="tl.mode === 'projects'" />
  <ActivityToolbar v-else-if="tl.mode === 'activity'" />
  <PlacesToolbar v-else />
</template>
