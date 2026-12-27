<script setup lang="ts">
/** One project: its video, title and caption, files, and approval. */
import { computed, ref, watch } from 'vue'
import StateBox from '@/features/storage/StateBox.vue'
import { studioService } from '@/services/studio'
import ApprovalPanel from './ApprovalPanel.vue'
import FilesPanel from './FilesPanel.vue'
import JobList from './JobList.vue'
import TextEditor from './TextEditor.vue'
import { fmtMedia, fmtTime, shortHash } from './format'
import { useStudio } from './store'

const props = defineProps<{ brand: string; projectId: string }>()
const st = useStudio()
watch(() => [props.brand, props.projectId], () => void st.loadProject(props.brand, props.projectId), { immediate: true })

const p = computed(() => (st.current?.brand_id === props.brand && st.current.id === props.projectId ? st.current : null))
const asset = (id: string | null | undefined) => p.value?.assets.find((a) => a.id === id) ?? null
const video = computed(() => asset(p.value?.video_asset_id))
const videoUrl = computed(() => studioService.assetUrl(video.value))
const poster = computed(() => studioService.assetUrl(asset(p.value?.cover_asset_id)) ?? undefined)
const broken = ref(false)
watch(videoUrl, () => (broken.value = false))
const noVideo = computed(() => {
  const v = video.value
  if (!v) return 'This project has no finished video yet.'
  if (v.archived) return 'The video is archived. Restore it to play it.'
  return 'The video file isn’t on this server any more.'
})
</script>

<template>
  <StateBox :state="st.project" what="the project" empty="" @retry="st.loadProject(brand, projectId)">
    <template v-if="p">
      <p v-if="p.state === 'archived'" class="m-0 rounded-r2 bg-fill px-3 py-2.5 text-[.88em]" role="status">This project is archived, so it is read-only.</p>
      <div class="grid items-start gap-5 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
        <section class="flex flex-col gap-2" aria-label="Video">
          <video v-if="videoUrl && !broken" :key="videoUrl" class="player" controls playsinline preload="metadata" :src="videoUrl" :poster="poster" :aria-label="`Video of ${p.title}`" data-test="player" @error="broken = true" />
          <div v-else class="player none" data-test="no-video"><span class="ms text-[34px] text-text3" aria-hidden="true">videocam_off</span><span>{{ broken ? 'This video didn’t load.' : noVideo }}</span><button v-if="broken" type="button" class="chip" @click="broken = false">Try again</button></div>
          <p v-if="p.render_required" class="m-0 flex gap-1.5 text-[.84em]" data-test="render-required"><span class="ms text-[18px] text-warn" aria-hidden="true">warning</span>This version needs an export before its video can be posted.<template v-if="video"> The player shows the original video.</template></p>
          <dl class="facts">
            <dt>Version</dt><dd>{{ p.current_revision }}</dd>
            <dt>Changed</dt><dd>{{ fmtTime(p.updated_at) }}</dd>
            <template v-if="video && fmtMedia(video)"><dt>Video</dt><dd>{{ fmtMedia(video) }}</dd></template>
            <dt>Content</dt><dd class="font-mono" :title="p.content_hash">{{ shortHash(p.content_hash) }}</dd>
          </dl>
        </section>
        <div class="flex min-w-0 flex-col gap-5">
          <JobList :project-id="p.id" />
          <TextEditor :project="p" />
          <ApprovalPanel :key="`${p.brand_id}/${p.id}`" :project="p" />
          <FilesPanel :project="p" />
        </div>
      </div>
    </template>
  </StateBox>
</template>

<style scoped>
.player {
  display: block;
  width: 100%;
  max-height: 62vh;
  border-radius: var(--r2);
  background: #000;
}
.player.none {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  background: var(--fill);
  color: var(--text2);
  font-size: 0.88em;
  text-align: center;
}
.facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 3px 12px;
  margin: 0;
  font-size: 0.84em;
}
.facts dt {
  color: var(--text2);
}
.facts dd {
  margin: 0;
}
</style>
