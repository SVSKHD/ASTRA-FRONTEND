<script setup lang="ts">
/** Timeline tab: projects with their progress timelines, or the workspace activity log. Both stay mounted (scroll is kept). */
import ProjectsPane from '@/features/projects/ProjectsPane.vue'
import ActivityView from './ActivityView.vue'
import { useTimeline } from './store'

const tl = useTimeline()
</script>

<template>
  <ProjectsPane v-show="tl.mode === 'projects'" />
  <ActivityView v-show="tl.mode === 'activity'" />
</template>
