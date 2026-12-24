<script setup lang="ts">
/**
 * Loading, error, empty and not-connected states of one builder read, in one place. The ready
 * state is the default slot. A 503 builder_disabled is shown by the dialog as a whole, not here.
 */
import type { LoadState } from '@/features/observatory/contracts'

defineProps<{ state: LoadState<unknown>; what: string; empty?: string; idleText?: string }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="state.status === 'idle'" class="text-[.82em] text-text2" data-state="idle">{{ idleText ?? '' }}</div>
  <div v-else-if="state.status === 'loading'" class="text-[.82em] text-text2" role="status" aria-live="polite" data-state="loading">Loading {{ what }}…</div>
  <div v-else-if="state.status === 'error'" class="flex flex-col gap-1.5 rounded-r2 px-3 py-2 text-[.82em]" style="background: color-mix(in oklch, var(--bad) 10%, transparent)" role="alert" data-state="error">
    <span class="font-semibold text-bad">Couldn’t load {{ what }}</span>
    <span class="text-text2">{{ state.message }}<template v-if="state.httpStatus"> (HTTP {{ state.httpStatus }}<template v-if="state.apiCode"> · {{ state.apiCode }}</template>)</template></span>
    <button v-if="state.retryable" type="button" class="chip self-start" @click="$emit('retry')">Try again</button>
  </div>
  <div v-else-if="state.status === 'empty'" class="text-[.82em] text-text2" data-state="empty">{{ empty ?? `No ${what} yet.` }}</div>
  <slot v-else />
</template>
