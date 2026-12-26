<script setup lang="ts">
/**
 * Loading, empty and error states of one observatory read; the ready state is the default slot.
 * A route this Aureon doesn't have yet says "needs a server update"; mock mode says "not connected".
 */
import { computed } from 'vue'
import { needsUpdate, notConnected, type LoadState } from './contracts'

const props = defineProps<{ state: LoadState<unknown>; what: string; empty: string }>()
defineEmits<{ retry: [] }>()
const kind = computed(() => (needsUpdate(props.state) ? 'update' : notConnected(props.state) ? 'offline' : 'error'))
</script>

<template>
  <p v-if="state.status === 'idle' || state.status === 'loading'" class="m-0 py-5 text-center text-[.86em] text-text2" role="status" data-test="state-loading">Loading {{ what }}…</p>
  <div v-else-if="state.status === 'error' && kind === 'update'" class="flex items-start gap-2 rounded-r2 bg-fill px-3 py-2.5 text-[.86em]" role="status" data-test="state-update">
    <span class="ms text-[19px] text-text3" aria-hidden="true">system_update</span>
    <span><b class="font-semibold">Needs a server update.</b> <span class="text-text2">This Aureon can’t show {{ what }} yet.</span></span>
  </div>
  <div v-else-if="state.status === 'error' && kind === 'offline'" class="flex items-start gap-2 rounded-r2 bg-fill px-3 py-2.5 text-[.86em]" role="status" data-test="state-offline">
    <span class="ms text-[19px] text-text3" aria-hidden="true">cloud_off</span>
    <span><b class="font-semibold">Not connected.</b> <span class="text-text2">Sign in to an account connected to Aureon to see {{ what }}.</span></span>
  </div>
  <div v-else-if="state.status === 'error'" class="flex flex-col items-start gap-1.5 rounded-r2 px-3 py-2.5 text-[.86em]" style="background: color-mix(in oklch, var(--bad) 10%, transparent)" role="alert" data-test="state-error">
    <span class="font-semibold text-bad">Couldn’t load {{ what }}</span>
    <span class="text-text2">{{ state.message }}</span>
    <button type="button" class="chip" @click="$emit('retry')">Try again</button>
  </div>
  <p v-else-if="state.status === 'empty'" class="m-0 py-5 text-center text-[.86em] text-text2" data-test="state-empty">{{ empty }}</p>
  <slot v-else />
</template>
