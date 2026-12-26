<script setup lang="ts">
/** One stored item. Protected items show a lock and the reason, and can't be ticked. */
import { computed } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import type { StorageItem } from '@/services/storage.types'
import { diskLabel, fmtAt, fmtBytes, itemIcon, selectable } from './format'

const props = defineProps<{ item: StorageItem; selected: boolean; locked?: string }>()
defineEmits<{ toggle: []; open: [] }>()
/** why the box is off, when it is */
const why = computed(() => {
  if (props.item.protected) return props.item.protect_reason || 'Protected by the server'
  if (!selectable(props.item)) return 'Nothing can be done with this item here'
  return props.locked ?? null
})
</script>

<template>
  <li class="row" :class="{ on: selected }" :data-item="item.id" :data-protected="item.protected || undefined">
    <span class="grid h-10 w-9 flex-none place-items-center">
      <span v-if="item.protected" class="ms text-[20px] text-text3" role="img" aria-label="Protected" :data-tip="why" data-test="lock">lock</span>
      <CheckBox v-else :model-value="selected" :disabled="!!why" :label="`Select ${item.name}`" @update:model-value="$emit('toggle')" />
    </span>
    <button type="button" class="body" :aria-label="`Open ${item.name}`" @click="$emit('open')">
      <span class="ms text-[22px] text-text2" aria-hidden="true">{{ itemIcon(item) }}</span>
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="truncate text-[.92em] font-[600]">{{ item.name }}</span>
        <span class="truncate font-mono text-[.72em] text-text2">{{ item.path }}</span>
        <span class="flex flex-wrap gap-x-2 text-[.76em] text-text2">
          <span v-if="item.files != null">{{ item.files.toLocaleString('en-US') }} {{ item.files === 1 ? 'file' : 'files' }}</span>
          <span>{{ item.service ? `Used by ${item.service}` : 'No known service' }}</span>
          <span>{{ diskLabel(item.disk) }}</span>
          <span>Changed {{ fmtAt(item.modified_at) }}</span>
        </span>
        <!-- e.g. which databases a Docker volume holds -->
        <span v-if="item.detail" class="break-words text-[.78em]" data-test="detail">{{ item.detail }}</span>
        <span v-if="why" class="text-[.76em] text-text2" data-test="reason"><b v-if="item.protected" class="mr-1 font-[620]">Protected.</b>{{ why }}</span>
      </span>
      <span class="flex-none text-right text-[.88em] font-[620] tabular-nums" :class="{ 'font-normal text-text2': item.bytes == null }" data-test="size">{{ fmtBytes(item.bytes) }}</span>
    </button>
  </li>
</template>

<style scoped>
.row {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  border-radius: var(--r3);
  padding: 4px 6px 4px 2px;
}
.row + .row {
  border-top: 1px solid var(--sep);
}
.row.on {
  background: var(--accent-soft);
}
.body {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: flex-start;
  gap: 10px;
  border: 0;
  border-radius: var(--r3);
  background: transparent;
  padding: 8px 4px;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.body:hover {
  background: var(--hover);
}
</style>
