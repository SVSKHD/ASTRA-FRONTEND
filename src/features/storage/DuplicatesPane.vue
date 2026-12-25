<script setup lang="ts">
/** Identical files, by content. One copy of each group always stays: the last one can't be ticked. */
import { computed, onMounted, ref, watch } from 'vue'
import type { StorageDuplicateGroup, StorageItem } from '@/services/storage.types'
import { useUi } from '@/stores/ui'
import ItemRow from './ItemRow.vue'
import SelectionBar from './SelectionBar.vue'
import StateBox from './StateBox.vue'
import { commonActions, fmtAt, fmtBytes } from './format'
import { useStorage } from './store'

const st = useStorage()
const ui = useUi()
onMounted(st.loadDuplicates)
const selected = ref(new Map<string, StorageItem>())
watch(
  () => st.rev,
  () => {
    selected.value = new Map()
    void st.loadDuplicates()
  },
)
const data = computed(() => (st.duplicates.status === 'ready' ? st.duplicates.data : null))
const lastCopy = (g: StorageDuplicateGroup, i: StorageItem) =>
  !selected.value.has(i.id) && g.items.every((x) => x.id === i.id || selected.value.has(x.id)) ? 'Keep at least one copy' : undefined
function toggle(i: StorageItem) {
  const m = new Map(selected.value)
  if (!m.delete(i.id)) m.set(i.id, i)
  selected.value = m
}
const picked = computed(() => [...selected.value.values()])
</script>

<template>
  <div class="flex flex-col gap-3">
    <StateBox :state="st.duplicates" what="duplicates" empty="No duplicates found." @retry="st.loadDuplicates">
      <template v-if="data">
        <p class="m-0 text-[.82em] text-text2" data-test="dup-scan">{{ data.scanned_at ? `Checked ${fmtAt(data.scanned_at)}.` : 'Files haven’t been compared yet.' }}<template v-if="data.partial"> Only part of the files were compared, so there may be more.</template></p>
        <p v-if="!data.groups.length && data.scanned_at" class="m-0 py-4 text-center text-[.86em] text-text2">No duplicates found.</p>
        <section v-for="g in data.groups" :key="g.sha256" class="rounded-r2 bg-fill px-2 py-2" :aria-label="`${g.items.length} identical files`" :data-group="g.sha256">
          <p class="m-0 px-2 pb-1 text-[.84em]"><b class="font-[640]">{{ g.items.length }} copies</b> of {{ fmtBytes(g.bytes) }} · {{ fmtBytes(g.wasted_bytes) }} wasted</p>
          <ul class="m-0 list-none p-0">
            <ItemRow v-for="i in g.items" :key="i.id" :item="i" :selected="selected.has(i.id)" :locked="lastCopy(g, i)" @toggle="toggle(i)" @open="ui.open('storageItem', { item: i })" />
          </ul>
        </section>
      </template>
    </StateBox>
    <SelectionBar :count="picked.length" :actions="commonActions(picked)" @act="(a) => st.request(a, [...selected.keys()])" @clear="selected = new Map()" />
  </div>
</template>
