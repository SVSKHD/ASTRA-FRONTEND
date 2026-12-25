<script setup lang="ts">
/** What happened to each item of an operation, with the server's own message. */
import type { StorageOperationItem } from '@/services/storage.types'

defineProps<{ items: StorageOperationItem[] }>()
const S: Record<StorageOperationItem['state'], { label: string; color: string }> = {
  queued: { label: 'Waiting', color: 'var(--text2)' },
  done: { label: 'Done', color: 'var(--ok)' },
  skipped: { label: 'Skipped', color: 'var(--warn)' },
  failed: { label: 'Failed', color: 'var(--bad)' },
}
</script>

<template>
  <ul class="m-0 flex max-h-[260px] list-none flex-col overflow-y-auto rounded-r2 bg-fill px-3 py-0.5 text-[.82em]" aria-label="Items in this operation">
    <li v-for="i in items" :key="i.id" class="flex items-start gap-2 border-b border-sep py-1.5 last:border-0">
      <span class="min-w-0 flex-1">
        <span class="block truncate font-[600]">{{ i.name }}</span>
        <span class="block truncate font-mono text-[.84em] text-text2">{{ i.path }}</span>
        <span v-if="i.message" class="block text-text2">{{ i.message }}</span>
      </span>
      <span class="flex-none font-semibold" :style="{ color: S[i.state].color }">{{ S[i.state].label }}</span>
    </li>
  </ul>
</template>
