<script setup lang="ts">
/** One AI call as Aureon recorded it: requested vs answering model, tokens, cost, latency. Unknown stays unknown. */
import { computed } from 'vue'
import { fmtMs, fmtTime } from '@/features/runtime/format'
import type { AiCall } from '@/services/observatory'
import { aiCallAttribution, aiCallModel, costText, tokensText } from './contracts'

const props = defineProps<{ call: AiCall; showTime?: boolean }>()
const m = computed(() => aiCallModel(props.call))
const a = computed(() => aiCallAttribution(props.call))
const cache = computed(() => {
  const r = props.call.cache_read_tokens
  const w = props.call.cache_write_tokens
  return r == null && w == null ? null : `cache ${r ?? 'unknown'} read · ${w ?? 'unknown'} written`
})
</script>

<template>
  <li class="flex flex-col gap-0.5 border-b border-sep px-2.5 py-1.5 text-[.78em] last:border-b-0" data-test="ai-call">
    <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span class="font-[620]">{{ call.purpose }}</span>
      <span class="text-text2">{{ call.provider }}</span>
      <span class="text-text2" data-field="necessity">{{ call.necessity }}</span>
      <span v-if="call.outcome !== 'ok' && call.outcome !== 'success'" class="text-warn">{{ call.outcome }}</span>
      <span v-if="showTime" class="ml-auto text-text3">{{ fmtTime(call.at) }}</span>
    </span>
    <span class="flex flex-wrap gap-x-3 gap-y-0.5 text-text2">
      <span data-field="model">Asked for <b class="font-mono font-normal text-text">{{ m.requested }}</b> · answered by <b class="font-mono font-normal" :class="m.differs ? 'text-warn' : 'text-text'">{{ m.actual }}</b></span>
    </span>
    <span class="flex flex-wrap gap-x-3 gap-y-0.5 text-text2">
      <span>Tokens <span class="text-text" data-field="tokens">{{ tokensText(a.tokens) }}</span></span>
      <span>Cost <span class="text-text" data-field="cost">{{ costText(a.costUsd) }}</span></span>
      <span>Latency <span class="text-text" data-field="latency">{{ fmtMs(call.latency_ms) }}</span></span>
      <span v-if="call.retry_count">Retries {{ call.retry_count }}</span>
      <span v-if="cache">{{ cache }}</span>
    </span>
  </li>
</template>
