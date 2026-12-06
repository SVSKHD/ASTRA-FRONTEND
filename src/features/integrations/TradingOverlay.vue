<script setup lang="ts">
/** Full-screen stand-in for the Astra trading workspace (simulated in-app hand-off). */
import { useSettings } from '@/stores/settings'
import { useIntegrations } from './store'

const settings = useSettings()
const st = useIntegrations()
</script>

<template>
  <div v-if="st.trading" role="dialog" aria-label="Astra trading workspace" class="absolute inset-0 z-[800] flex flex-col bg-bg" style="animation: fadeIn 0.25s">
    <div class="flex flex-none items-center gap-2.5 border-b border-sep px-3.5 py-3">
      <button
        class="flex h-9 cursor-pointer items-center gap-1.5 rounded-[18px] border border-line bg-glass-strong pl-2.5 pr-3.5 font-semibold"
        @click="st.backTrade()"
      >
        <span class="ms text-[19px]">arrow_back</span>Back to workspace
      </button>
      <span class="truncate text-[.82em] text-text2">Astra trading · {{ settings.s.tradeUrl || '/trading' }} · simulated hand-off</span>
    </div>
    <div
      class="m-4 grid flex-1 place-items-center rounded-r1 border border-dashed border-text3 p-5 text-center"
      style="background: repeating-linear-gradient(135deg, var(--fill) 0 10px, transparent 10px 20px)"
    >
      <div class="flex flex-col items-center gap-1.5">
        <span class="ms text-[40px] text-text3">candlestick_chart</span>
        <span class="font-mono text-[.82em] text-text2">The existing Astra trading workspace loads here</span>
      </div>
    </div>
  </div>
</template>
