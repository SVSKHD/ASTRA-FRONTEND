<script setup lang="ts">
/** Cleanup: the lists worth looking at. They only find things; every change is reviewed first. */
import { computed, ref } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import type { StorageItemsQuery } from '@/services/storage.types'
import DuplicatesPane from './DuplicatesPane.vue'
import HistoryPane from './HistoryPane.vue'
import ItemBrowser from './ItemBrowser.vue'
import TrashPane from './TrashPane.vue'
import { useStorage, type CleanupSection } from './store'

const st = useStorage()
const TABS: { k: CleanupSection; l: string; i: string }[] = [
  { k: 'large', l: 'Large files', i: 'expand' },
  { k: 'unused', l: 'Unused', i: 'hourglass_empty' },
  { k: 'duplicates', l: 'Duplicates', i: 'content_copy' },
  { k: 'images', l: 'Docker images', i: 'deployed_code' },
  { k: 'trash', l: 'Trash', i: 'delete' },
  { k: 'history', l: 'History', i: 'history' },
]
const MIB = 1024 ** 2
const min = ref(String(1024 * MIB))
const days = ref('90')
const MINS = [
  { value: String(100 * MIB), label: 'Over 100 MiB' },
  { value: String(1024 * MIB), label: 'Over 1 GiB' },
  { value: String(10 * 1024 * MIB), label: 'Over 10 GiB' },
]
const DAYS = [30, 90, 180, 365].map((d) => ({ value: String(d), label: `Unused for ${d} days` }))
const query = computed<StorageItemsQuery>(() => {
  const base = { state: 'eligible', sort: 'size', order: 'desc' } as const
  if (st.cleanup === 'images') return { ...base, category: 'docker_images' }
  if (st.cleanup === 'unused') return { ...base, unused_days: Number(days.value) }
  return { ...base, min_bytes: Number(min.value) }
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <nav v-roving role="tablist" aria-label="Cleanup" class="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      <button v-for="t in TABS" :key="t.k" type="button" role="tab" class="chip flex-none" :class="{ '!bg-accent-soft !text-accent': st.cleanup === t.k }" :aria-selected="st.cleanup === t.k" :data-cleanup="t.k" @click="st.cleanup = t.k">
        <span class="ms text-[16px]" aria-hidden="true">{{ t.i }}</span>{{ t.l }}
      </button>
    </nav>
    <DuplicatesPane v-if="st.cleanup === 'duplicates'" />
    <TrashPane v-else-if="st.cleanup === 'trash'" />
    <HistoryPane v-else-if="st.cleanup === 'history'" />
    <template v-else>
      <MenuSelect v-if="st.cleanup === 'large'" v-model="min" class="self-start" variant="chip" label="Size" :options="MINS" />
      <MenuSelect v-else-if="st.cleanup === 'unused'" v-model="days" class="self-start" variant="chip" label="Age" :options="DAYS" />
      <p v-else class="m-0 text-[.82em] text-text2">Only images the server says can be removed. Protected ones are in the library.</p>
      <ItemBrowser :key="st.cleanup" :query="query" empty="Nothing to clean up here." />
    </template>
  </div>
</template>
