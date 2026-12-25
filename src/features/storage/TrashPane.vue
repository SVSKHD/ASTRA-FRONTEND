<script setup lang="ts">
/** Trash: restore or delete for good. Expired items are only offered for deletion, never removed on their own. */
import { computed, onMounted, ref, watch } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import SelectionBar from './SelectionBar.vue'
import StateBox from './StateBox.vue'
import { diskLabel, fmtAt, fmtBytes } from './format'
import { useStorage } from './store'

const st = useStorage()
onMounted(st.loadTrash)
const selected = ref(new Set<string>())
watch(
  () => st.rev,
  () => {
    selected.value = new Set()
    void st.loadTrash()
  },
)
const data = computed(() => (st.trash.status === 'ready' ? st.trash.data : null))
const expired = computed(() => data.value?.items.filter((i) => i.expired) ?? [])
function toggle(id: string) {
  const s = new Set(selected.value)
  if (!s.delete(id)) s.add(id)
  selected.value = s
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <StateBox :state="st.trash" what="the trash" empty="The trash is empty." @retry="st.loadTrash">
      <template v-if="data">
        <div class="flex flex-wrap items-center gap-2 text-text2">
          <span class="min-w-0 flex-1 text-[.82em]">{{ data.items.length }} {{ data.items.length === 1 ? 'item' : 'items' }} · {{ fmtBytes(data.total_bytes) }}. Kept for {{ data.retention_days }} days, then offered for deletion. Space is freed only when you delete for good.</span>
          <button v-if="expired.length" type="button" class="chip" data-test="pick-expired" @click="selected = new Set(expired.map((i) => i.id))">Select {{ expired.length }} expired</button>
        </div>
        <ul class="m-0 flex list-none flex-col p-0" aria-label="Trash">
          <li v-for="i in data.items" :key="i.id" class="flex items-start gap-3 border-b border-sep py-2.5 last:border-0" :data-trash="i.id">
            <CheckBox class="mt-1" :model-value="selected.has(i.id)" :label="`Select ${i.name}`" @update:model-value="toggle(i.id)" />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="truncate text-[.92em] font-[600]">{{ i.name }}</span>
              <span class="truncate font-mono text-[.72em] text-text2">{{ i.original_path }}</span>
              <span class="text-[.76em] text-text2">{{ diskLabel(i.disk) }} · Deleted {{ fmtAt(i.deleted_at) }} by {{ i.deleted_by ?? 'unknown' }} · <span :class="{ 'font-semibold text-warn': i.expired }">{{ i.expired ? 'Past its keep date' : `Kept until ${fmtAt(i.expires_at)}` }}</span></span>
            </span>
            <span class="flex-none text-[.88em] font-[620] tabular-nums">{{ fmtBytes(i.bytes) }}</span>
          </li>
        </ul>
      </template>
    </StateBox>
    <SelectionBar :count="selected.size" :actions="['restore', 'purge']" @act="(a) => st.request(a, [...selected])" @clear="selected = new Set()" />
  </div>
</template>
