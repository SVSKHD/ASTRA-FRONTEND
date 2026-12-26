<script setup lang="ts">
/** The course builder's timeline for the open course: steps, AI accounting and Stop. */
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useCourses } from '../courses/store'
import JobProgress from '../courses/JobProgress.vue'

const C = useCourses()
</script>

<template>
  <GlassDialog name="learnCourseActivity" label="Course building" icon="motion_photos_on" size="M">
    <JobProgress v-if="C.job" :job="C.job" :validating="!!C.validating" :size="72" />
    <p v-else class="m-0 text-[.88em] text-text2">Nothing has been built for this course in this session. Building activity appears here while lessons are written.</p>
    <template v-if="C.job?.status === 'running'" #footer>
      <span class="text-[.78em] text-text3">Stopping keeps the part being written.</span>
      <button class="btn btn-quiet" :disabled="C.job.cancel_requested" @click="C.cancel()">{{ C.job.cancel_requested ? 'Stopping…' : 'Stop' }}</button>
    </template>
  </GlassDialog>
</template>
