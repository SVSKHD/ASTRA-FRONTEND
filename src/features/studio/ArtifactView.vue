<script setup lang="ts">
/** Exactly what an approval holds, destination by destination. Unknown shapes are shown raw, never guessed. */
import { computed } from 'vue'
import { studioService, type StudioApproval, type StudioProject } from '@/services/studio'
import { OPTION, platformLabel, readArtifact, usesVideo, type ArtifactMedia } from './artifact'
import { fmtBytes, roleLabel, shortHash } from './format'

const props = defineProps<{ approval: StudioApproval; project: StudioProject }>()
const art = computed(() => readArtifact(props.approval.artifact))
const raw = computed(() => JSON.stringify(props.approval.artifact, null, 2))
const asset = (m: ArtifactMedia) => props.project.assets.find((a) => a.id === m.assetId && a.sha256 === m.sha256)
const url = (m: ArtifactMedia) => studioService.assetUrl(asset(m))
const name = (m: ArtifactMedia) => {
  const a = asset(m)
  return `${a ? roleLabel(a.role) : 'File'} · ${m.mediaType} · ${fmtBytes(m.bytes)} · ${shortHash(m.sha256)}`
}
</script>

<template>
  <ul v-if="art" class="m-0 flex list-none flex-col gap-2.5 p-0" data-test="artifact">
    <li v-for="d in art.destinations" :key="d.accountId" class="flex flex-col gap-2 rounded-r2 bg-fill px-3.5 py-3 text-[.9em]" data-test="artifact-destination">
      <span class="font-[650]">{{ platformLabel(d.platform) }} · {{ d.username }} · {{ d.postType }}</span>
      <dl>
        <dt>Title</dt><dd data-test="artifact-title">{{ d.title || 'Empty' }}</dd>
        <dt>Caption</dt><dd class="whitespace-pre-wrap" data-test="artifact-caption">{{ d.caption || 'Empty' }}</dd>
        <template v-if="d.media.length"><dt>Files, in this order</dt><dd><ol class="m-0 pl-4"><li v-for="m in d.media" :key="m.assetId"><a v-if="url(m)" :href="url(m)!" target="_blank" rel="noopener">{{ name(m) }}</a><template v-else>{{ name(m) }}</template></li></ol></dd></template>
        <template v-else-if="usesVideo(d.postType) && art.video"><dt>Video</dt><dd data-test="artifact-video"><a v-if="url(art.video)" :href="url(art.video)!" target="_blank" rel="noopener">{{ name(art.video) }}</a><template v-else>{{ name(art.video) }}</template></dd></template>
        <template v-if="art.cover"><dt>Project cover</dt><dd><a v-if="url(art.cover)" :href="url(art.cover)!" target="_blank" rel="noopener">{{ name(art.cover) }}</a><template v-else>{{ name(art.cover) }}</template></dd></template>
        <template v-for="[k, v] in d.options" :key="k"><dt>{{ OPTION[k] ?? k }}</dt><dd :data-test="`artifact-option-${k}`">{{ v }}</dd></template>
      </dl>
    </li>
  </ul>
  <div v-else class="flex flex-col gap-1.5" data-test="artifact-raw">
    <span class="text-[.86em]">This app doesn’t know this form of approval, so here is the record itself.</span>
    <pre class="m-0 max-h-[320px] overflow-auto rounded-r2 bg-fill p-3 text-[.78em]" tabindex="0">{{ raw }}</pre>
  </div>
</template>

<style scoped>
dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 4px 12px;
  margin: 0;
}
dt {
  color: var(--text2);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 520px) {
  dl {
    grid-template-columns: minmax(0, 1fr);
    gap: 1px;
  }
  dd {
    margin-bottom: 6px;
  }
}
</style>
