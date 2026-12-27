<script setup lang="ts">
/** Background work of one brand (or one project). Reads and cancels; it never starts anything again. */
import { computed, ref } from 'vue'
import { useStudioGate } from './gate'
import { JOB_STATUS, errorText, isJobOpen, jobKind } from './format'
import { useStudioRoute } from './route'
import { useStudio, type TrackedJob } from './store'

const props = defineProps<{ projectId?: string }>()
const st = useStudio()
const gate = useStudioGate()
const { go } = useStudioRoute()
const list = computed(() => st.jobList.filter((t) => !props.projectId || t.job.project_id === props.projectId))
const err = ref('')

/** The project an import made: the job names it, or its result does. */
const madeProject = (t: TrackedJob) => {
  const id = t.job.project_id ?? t.job.result?.project_id
  return !props.projectId && t.job.status === 'succeeded' && typeof id === 'string' ? id : null
}
async function cancel(t: TrackedJob) {
  err.value = ''
  try {
    await st.cancelJob(t.job.id)
  } catch (e) {
    err.value = errorText(e)
  }
}
</script>

<template>
  <section v-if="list.length" class="flex flex-col gap-1.5" aria-label="Background work" data-test="jobs">
    <span class="label">Background work</span>
    <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
      <li v-for="t in list" :key="t.job.id" class="flex flex-col gap-1.5 rounded-r2 bg-fill px-3 py-2.5 text-[.88em]" data-test="job" :data-status="t.job.status">
        <div class="flex flex-wrap items-center gap-2">
          <span class="ms text-[20px]" :style="{ color: JOB_STATUS[t.job.status].color }" aria-hidden="true">{{ JOB_STATUS[t.job.status].icon }}</span>
          <span class="font-[620]">{{ jobKind(t.job) }}</span>
          <span class="text-text2" role="status">{{ t.job.cancel_requested && isJobOpen(t.job) ? 'Stopping' : JOB_STATUS[t.job.status].label }}<template v-if="t.job.status === 'running'"> · {{ t.job.progress }} %</template></span>
          <span class="flex-1" />
          <button v-if="t.lost" type="button" class="chip" data-test="recheck" @click="st.recheck(t.job.id)">Look again</button>
          <button v-else-if="isJobOpen(t.job) && !t.job.cancel_requested && gate.can(t.brand, 'edit')" type="button" class="chip" data-test="cancel-job" @click="cancel(t)">Cancel</button>
          <button v-if="madeProject(t)" type="button" class="chip" data-test="open-made" @click="go({ view: 'project', brand: t.brand, id: madeProject(t)! })">Open project</button>
          <button v-if="t.lost || !isJobOpen(t.job)" type="button" class="chip" :aria-label="`Hide ${jobKind(t.job)}`" @click="st.dismissJob(t.job.id)">Hide</button>
        </div>
        <div v-if="t.job.status === 'running'" class="h-1 overflow-hidden rounded-full bg-sep" role="progressbar" :aria-valuenow="t.job.progress" aria-valuemin="0" aria-valuemax="100" :aria-label="`${jobKind(t.job)} progress`"><div class="h-full rounded-full bg-accent transition-[width]" :style="{ width: `${t.job.progress}%` }" /></div>
        <p v-if="t.lost" class="m-0 text-warn" data-test="job-lost">Aureon stopped answering about this, so how it ended isn’t known here.</p>
        <p v-if="t.job.status === 'needs_review'" class="m-0" data-test="job-review">Nobody knows how this ended, so it is not repeated. Someone has to check the result first.</p>
        <p v-if="t.job.error" class="m-0 text-text2" data-test="job-error">{{ t.job.error }}</p>
      </li>
    </ul>
    <span v-if="err" role="alert" class="text-[.84em] text-bad">{{ err }}</span>
  </section>
</template>
