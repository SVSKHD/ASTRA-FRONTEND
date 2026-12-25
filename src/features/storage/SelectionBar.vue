<script setup lang="ts">
/** What is ticked and what can be done with it. Buttons only open the review dialog. */
import type { StorageAction } from '@/services/storage.types'
import { MAX_PLAN_IDS } from '@/services/storage'
import { ACTION } from './format'

defineProps<{ count: number; actions: StorageAction[]; size?: string; note?: string }>()
defineEmits<{ act: [action: StorageAction]; clear: [] }>()
</script>

<template>
  <div v-if="count" class="glass-strong sticky bottom-7 z-[2] flex flex-wrap items-center gap-2 rounded-r2 px-3 py-2" style="background-color: var(--bg)" role="region" aria-label="Selection" data-test="selection">
    <span class="min-w-0 flex-1 text-[.86em]"><b>{{ count }} selected</b><template v-if="size"> · {{ size }}</template></span>
    <span v-if="count > MAX_PLAN_IDS" class="text-[.8em] text-warn">Pick at most {{ MAX_PLAN_IDS }} at a time.</span>
    <span v-else-if="!actions.length" class="text-[.8em] text-text2">{{ note ?? 'These items don’t share an action. Pick one kind.' }}</span>
    <template v-else>
      <button v-for="a in actions" :key="a" type="button" class="btn !h-9" :class="ACTION[a].danger ? 'btn-danger' : 'btn-primary'" :data-action="a" @click="$emit('act', a)">
        <span class="ms text-[18px]" aria-hidden="true">{{ ACTION[a].icon }}</span>{{ ACTION[a].label }}…
      </button>
    </template>
    <button type="button" class="chip" @click="$emit('clear')">Clear</button>
  </div>
</template>
