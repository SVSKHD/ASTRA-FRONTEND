<script setup lang="ts">
/**
 * One stored item: what it is, who uses it, why it is protected, and a preview served by Aureon.
 * Text previews are fetched as text and shown as text; nothing from a file is ever run as markup.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { storageService } from '@/services/storage'
import type { ItemAction, StorageItem } from '@/services/storage.types'
import { useUi } from '@/stores/ui'
import { ACTION, categoryLabel, diskLabel, fmtAt, fmtBytes, itemIcon } from '../format'
import { useStorage } from '../store'

const props = defineProps<{ item: StorageItem }>()
const ui = useUi()
const st = useStorage()
const src = computed(() => storageService.previewUrl(props.item.id))
const failed = ref('')
const text = ref<string | null>(null)
const ctl = new AbortController()

onMounted(async () => {
  if (props.item.preview !== 'text') return
  try {
    text.value = await storageService.previewText(props.item.id, ctl.signal)
  } catch (e) {
    if (!ctl.signal.aborted) failed.value = e instanceof ApiError ? e.message : 'Aureon did not answer.'
  }
})
onBeforeUnmount(() => ctl.abort())
const mediaFailed = () => (failed.value = 'This file can’t be shown here. Aureon may not be able to read it, or the browser doesn’t support its format.')

const facts = computed<[string, string][]>(() => [
  ...(props.item.detail ? ([['Details', props.item.detail]] as [string, string][]) : []),
  ['Size', fmtBytes(props.item.bytes)],
  ['Used by', props.item.service ?? 'no known service'],
  ['Category', categoryLabel(props.item.category)],
  ['Disk', diskLabel(props.item.disk)],
  ['Changed', fmtAt(props.item.modified_at)],
  ['Path', props.item.path],
])
function act(a: ItemAction) {
  ui.close('storageItem')
  st.request(a, [props.item.id])
}
</script>

<template>
  <GlassDialog name="storageItem" :label="item.name" :icon="itemIcon(item)" size="M">
    <div v-if="item.protected" class="flex gap-2 rounded-r2 bg-fill px-3 py-2.5 text-[.86em]" role="note" data-test="protected">
      <span class="ms text-[18px] text-text2" aria-hidden="true">lock</span>
      <span><b class="font-[620]">Protected.</b> {{ item.protect_reason || 'Protected by the server' }}</span>
    </div>

    <template v-if="item.preview">
      <p v-if="failed" class="m-0 rounded-r2 bg-fill px-3 py-6 text-center text-[.84em] text-text2" role="status" data-test="preview-failed">{{ failed }}</p>
      <img v-else-if="item.preview === 'image'" :src="src" :alt="item.name" class="max-h-[50vh] w-full rounded-r2 bg-fill object-contain" @error="mediaFailed" />
      <video v-else-if="item.preview === 'video'" :src="src" controls playsinline preload="metadata" :aria-label="item.name" class="max-h-[50vh] w-full rounded-r2 bg-fill" @error="mediaFailed" />
      <audio v-else-if="item.preview === 'audio'" :src="src" controls preload="metadata" :aria-label="item.name" class="w-full" @error="mediaFailed" />
      <p v-else-if="text === null" class="m-0 text-[.84em] text-text2" role="status">Loading the preview…</p>
      <template v-else>
        <pre class="m-0 max-h-[40vh] overflow-auto whitespace-pre-wrap break-words rounded-r2 bg-fill p-3 font-mono text-[.76em]" tabindex="0" aria-label="Text preview" data-test="text-preview">{{ text || 'This file is empty.' }}</pre>
        <span class="text-[.76em] text-text2">Shows the first 64 KiB at most.</span>
      </template>
    </template>
    <p v-else class="m-0 text-[.84em] text-text2">No preview for this item.</p>

    <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[.86em]">
      <template v-for="[k, v] in facts" :key="k">
        <dt class="text-text2">{{ k }}</dt>
        <dd class="m-0 break-words" :class="{ 'font-mono text-[.9em]': k === 'Path' }" :data-field="k">{{ v }}</dd>
      </template>
    </dl>

    <template v-if="!item.protected && item.actions.length" #footer>
      <span class="flex-1" />
      <button v-for="a in item.actions" :key="a" type="button" class="btn" :class="ACTION[a].danger ? 'btn-danger' : 'btn-primary'" :data-action="a" @click="act(a)">
        <span class="ms text-[18px]" aria-hidden="true">{{ ACTION[a].icon }}</span>{{ ACTION[a].label }}…
      </button>
    </template>
  </GlassDialog>
</template>
