<script setup lang="ts">
/** Timeline toolbar: Projects / Activity, then the tools of the one shown. */
import { watchEffect } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import ProjectsToolbar from '@/features/projects/ProjectsToolbar.vue'
import { tabHeader } from '@/components/shell/header'
import ActivityToolbar from './ActivityToolbar.vue'
import { useTimeline } from './store'

const tl = useTimeline()
watchEffect(() => (tabHeader.timeline.title = tl.mode === 'projects' ? 'Projects' : 'Activity'))
const MODES = [
  { k: 'projects' as const, l: 'Projects', i: 'folder_special', tip: 'Projects' },
  { k: 'activity' as const, l: 'Activity', i: 'history', tip: 'All activity' },
]
</script>

<template>
  <SegmentedControl v-model="tl.mode" :options="MODES" label="Show" small class="flex-none" />
  <ProjectsToolbar v-if="tl.mode === 'projects'" />
  <ActivityToolbar v-else />
</template>
