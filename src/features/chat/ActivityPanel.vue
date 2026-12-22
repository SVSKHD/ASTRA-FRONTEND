<script setup lang="ts">
/**
 * What the AI actually did for the current turn: the real events from Aureon's stream (sent,
 * accepted, tools with their status and time, first token, suggestions, done / stopped / failed),
 * with elapsed time. Reasoning is shown only if a provider ever sends a summary; nothing is
 * invented and private chain-of-thought is never shown.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Panel } from './store'

const props = defineProps<{ p: Panel; label: string }>()
const emit = defineEmits<{ close: [] }>()
const now = ref(Date.now())
let t: ReturnType<typeof setInterval> | undefined
watch(
  () => props.p.busy,
  (b) => {
    clearInterval(t)
    if (b) t = setInterval(() => (now.value = Date.now()), 250)
    now.value = Date.now()
  },
  { immediate: true },
)
onBeforeUnmount(() => clearInterval(t))
const elapsed = computed(() => {
  if (!props.p.startedAt) return ''
  const end = props.p.busy ? now.value : props.p.endedAt || now.value
  return ((end - props.p.startedAt) / 1000).toFixed(1) + ' s'
})
const at = (ms: number) => '+' + ((ms - props.p.startedAt) / 1000).toFixed(1) + ' s'
const ICON: Record<string, string> = { sent: 'send', meta: 'hub', tool: 'build', 'first-token': 'edit_note', artifact: 'deployed_code', suggestion: 'lightbulb', done: 'check_circle', cancelled: 'stop_circle', error: 'error' }
const STATUS: Record<string, string> = { running: 'running', ok: 'done', error: 'failed', refused: 'refused', awaiting_approval: 'waiting for approval' }
</script>

<template>
  <section class="apn glass-strong" role="dialog" :aria-label="`${label} activity`" @keydown.esc="emit('close')">
    <header class="flex items-center gap-2">
      <span class="min-w-0 flex-1 truncate text-[.86em] font-[650]">{{ label }} · activity</span>
      <span v-if="elapsed" class="font-mono text-[.76em] text-text3" aria-live="off">{{ elapsed }}</span>
      <button class="x" aria-label="Close activity" @click="emit('close')"><span class="ms text-[18px]">close</span></button>
    </header>
    <ol v-if="p.events.length" class="m-0 flex list-none flex-col gap-1.5 p-0" aria-live="polite">
      <li v-for="e in p.events" :key="e.key" class="row" :class="e.kind">
        <span class="ms text-[16px]">{{ ICON[e.kind] || 'radio_button_checked' }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate">{{ e.label }}<template v-if="e.status"> · {{ STATUS[e.status] || e.status }}</template></span>
          <span v-if="e.detail" class="truncate text-[.86em] text-text3">{{ e.detail }}</span>
        </span>
        <span class="font-mono text-[.78em] text-text3">{{ e.ms != null ? (e.ms >= 1000 ? (e.ms / 1000).toFixed(1) + ' s' : e.ms + ' ms') : at(e.at) }}</span>
      </li>
    </ol>
    <p v-else class="m-0 py-3 text-center text-[.84em] text-text3">Nothing yet · send a message</p>
    <p class="m-0 text-[.74em] leading-snug text-text3">Only events Aureon reports are shown. Reasoning appears here only if the provider sends a summary.</p>
  </section>
</template>

<style scoped>
.apn {
  position: absolute;
  top: 52px;
  right: 8px;
  z-index: 20;
  display: flex;
  width: min(340px, calc(100% - 16px));
  max-height: min(420px, 70%);
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--r2);
  box-shadow: var(--edge), var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
  animation: apn-in 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}
.row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 0.84em;
}
.row .ms {
  margin-top: 1px;
  color: var(--accent);
}
.row.error .ms {
  color: var(--bad);
}
.row.done .ms {
  color: var(--ok);
}
.x {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
@keyframes apn-in {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
}
@media (prefers-reduced-motion: reduce) {
  .apn {
    animation: none;
  }
}
</style>
