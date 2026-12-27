<script setup lang="ts">
/** The project's files, and adding one. An interrupted upload goes on where Studio has it. */
import { computed, ref } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { studioService, type StudioProject, type StudioUploadRole } from '@/services/studio'
import { ROLES, fmtBytes, fmtMedia, roleLabel } from './format'
import { useStudioGate } from './gate'
import { useStudio, type UploadState } from './store'

const props = defineProps<{ project: StudioProject }>()
const st = useStudio()
const gate = useStudioGate()
const canEdit = computed(() => gate.can(props.project.brand_id, 'edit') && props.project.state === 'active')
const uploads = computed(() => st.uploads.filter((u) => u.brand === props.project.brand_id && u.project === props.project.id))
const role = ref<StudioUploadRole>('image')
const license = ref('')
const attribution = ref('')
const picker = ref<HTMLInputElement | null>(null)
const accept = computed(() => ROLES.find((r) => r.value === role.value)?.accept || undefined)
const err = ref('')

function chosen(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // the same file can be chosen again
  err.value = ''
  if (!file) return
  if (!file.size) return void (err.value = 'This file is empty.')
  void st.upload(props.project, file, role.value, license.value.trim(), attribution.value.trim())
}
const percent = (u: UploadState) => Math.floor((u.offset / u.file.size) * 100)
const status = (a: StudioProject['assets'][number]) => (a.archived ? 'Archived' : a.available ? '' : 'File deleted')
</script>

<template>
  <section class="flex flex-col gap-2.5" aria-label="Files">
    <span class="label">Files ({{ project.assets.length }})</span>
    <ul v-if="project.assets.length" class="files" data-test="assets">
      <li v-for="a in project.assets" :key="a.id">
        <span class="min-w-0 flex-1"><span class="block font-[600]">{{ roleLabel(a.role) }}</span><span class="block truncate text-text2">{{ [a.media_type, fmtBytes(a.bytes), fmtMedia(a)].filter(Boolean).join(' · ') }}</span><span v-if="a.license || a.attribution" class="block truncate text-text2">{{ [a.license, a.attribution].filter(Boolean).join(' · ') }}</span></span>
        <span v-if="status(a)" class="flex-none text-text2">{{ status(a) }}</span>
        <a v-else-if="a.url" class="flex-none" :href="studioService.assetUrl(a)!" target="_blank" rel="noopener" :aria-label="`Open ${roleLabel(a.role)} in a new tab`">Open</a>
      </li>
    </ul>
    <p v-else class="m-0 text-[.86em] text-text2">No files yet.</p>

    <ul v-if="uploads.length" class="files" aria-label="Uploads" data-test="uploads">
      <li v-for="u in uploads" :key="u.key" class="!flex-col !items-stretch" data-test="upload" :data-state="u.state">
        <div class="flex flex-wrap items-center gap-2">
          <span class="min-w-0 flex-1 truncate font-[600]">{{ u.file.name }}</span>
          <span class="text-text2 tabular-nums">{{ u.state === 'done' ? 'Uploaded' : `${percent(u)} % of ${fmtBytes(u.file.size)}` }}</span>
          <button v-if="u.state === 'sending'" type="button" class="chip" data-test="pause" @click="st.pauseUpload(u.key)">Pause</button>
          <button v-else-if="u.state !== 'done'" type="button" class="chip" data-test="resume" @click="st.resumeUpload(u.key)">{{ u.id ? 'Go on' : 'Start again' }}</button>
          <button type="button" class="chip" :aria-label="`${u.state === 'done' ? 'Hide' : 'Remove'} ${u.file.name}`" data-test="remove-upload" @click="st.removeUpload(u.key)">{{ u.state === 'done' ? 'Hide' : 'Remove' }}</button>
        </div>
        <div v-if="u.state !== 'done'" class="h-1 overflow-hidden rounded-full bg-sep" role="progressbar" :aria-valuenow="percent(u)" aria-valuemin="0" aria-valuemax="100" :aria-label="`Upload of ${u.file.name}`"><div class="h-full rounded-full bg-accent transition-[width]" :style="{ width: `${percent(u)}%` }" /></div>
        <span v-if="u.error" role="alert" class="text-bad" data-test="upload-error">{{ u.error }}</span>
      </li>
    </ul>

    <div v-if="canEdit" class="flex flex-col gap-2.5 rounded-r2 border border-sep p-3">
      <div class="grid gap-2.5 sm:grid-cols-3">
        <div class="flex flex-col gap-1.5"><span class="label">Use as</span><MenuSelect :model-value="role" :options="ROLES" label="Use as" @update:model-value="role = $event as StudioUploadRole" /></div>
        <label class="flex flex-col gap-1.5"><span class="label">License (optional)</span><input v-model="license" class="field" maxlength="500" /></label>
        <label class="flex flex-col gap-1.5"><span class="label">Credit (optional)</span><input v-model="attribution" class="field" maxlength="500" /></label>
      </div>
      <input ref="picker" type="file" class="hidden" :accept="accept" aria-label="File to upload" data-test="file" @change="chosen" />
      <button type="button" class="btn btn-quiet self-start" data-test="choose-file" @click="picker?.click()"><span class="ms text-[19px]" aria-hidden="true">upload</span>Upload a file</button>
      <span v-if="err" role="alert" class="text-[.86em] text-bad">{{ err }}</span>
    </div>
  </section>
</template>

<style scoped>
.files {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 2px 12px;
  list-style: none;
  border-radius: var(--r2);
  background: var(--fill);
  font-size: 0.86em;
}
.files li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
}
.files li + li {
  border-top: 1px solid var(--sep);
}
</style>
