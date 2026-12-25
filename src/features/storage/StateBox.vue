<script setup lang="ts">
/** Loading, error and empty states of one storage read; the ready state is the default slot. */
import type { LoadState } from '@/features/observatory/contracts'

defineProps<{ state: LoadState<unknown>; what: string; empty: string }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <p v-if="state.status === 'idle' || state.status === 'loading'" class="m-0 py-6 text-center text-[.86em] text-text2" role="status">Loading {{ what }}…</p>
  <div v-else-if="state.status === 'error'" class="flex flex-col items-start gap-1.5 rounded-r2 px-3 py-2.5 text-[.86em]" style="background: color-mix(in oklch, var(--bad) 10%, transparent)" role="alert" data-test="state-error">
    <span class="font-semibold text-bad">Couldn’t load {{ what }}</span>
    <span class="text-text2">{{ state.message }}</span>
    <button type="button" class="chip" @click="$emit('retry')">Try again</button>
  </div>
  <p v-else-if="state.status === 'empty'" class="m-0 py-6 text-center text-[.86em] text-text2" data-test="state-empty">{{ empty }}</p>
  <slot v-else />
</template>
