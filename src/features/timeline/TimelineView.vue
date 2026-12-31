<script setup lang="ts">
/**
 * Timeline tab: projects with their progress timelines, the workspace activity log, or Places to
 * Visit. All stay mounted once shown (each keeps its scroll and state); Places is loaded lazily the
 * first time it is opened.
 */
import { defineAsyncComponent, watchEffect } from 'vue'
import ProjectsPane from '@/features/projects/ProjectsPane.vue'
import ActivityView from './ActivityView.vue'
import { useTimeline } from './store'

const PlacesView = defineAsyncComponent(() => import('@/features/places/PlacesView.vue'))
const tl = useTimeline()
watchEffect(() => {
  if (tl.mode === 'places') tl.placesSeen = true
})
</script>

<template>
  <div v-swipe-tabs="'Timeline sections'" class="h-full">
    <ProjectsPane v-show="tl.mode === 'projects'" />
    <ActivityView v-show="tl.mode === 'activity'" />
    <PlacesView v-if="tl.placesSeen" v-show="tl.mode === 'places'" />
  </div>
</template>
