<script setup lang="ts">
/**
 * The AI activity bubble (Chat, Trip Assistant): a Thinking Orb (the `thinking-orbs` engine via
 * ThinkingOrb.vue, on its contrast plate) tinted in the responding provider's colour, with the
 * provider's mark as a small badge. The state comes only from real events (never a guess or an
 * invented "reasoning" step):
 *   idle · listening · transcribing · understanding · thinking · searching · tools · artifact ·
 *   streaming · completed · failed · cancelled
 * The orb renders only while something moves, pauses off screen and in hidden tabs, and is one
 * still frame with reduced motion. Fixed size: it never shifts layout. Click opens the activity panel.
 */
import { computed } from 'vue'
import ProviderLogo from './ProviderLogo.vue'
import ThinkingOrb, { type OrbActivity } from './ThinkingOrb.vue'

export type BubbleState =
  | 'idle' | 'listening' | 'transcribing' | 'understanding' | 'thinking' | 'searching' | 'tools'
  | 'artifact' | 'streaming' | 'completed' | 'failed' | 'cancelled'

const props = withDefaults(defineProps<{ provider: string; state: BubbleState; size?: number; label?: string; elapsed?: string }>(), { size: 44 })
const emit = defineEmits<{ open: [] }>()

const WORDS: Record<BubbleState, string> = {
  idle: 'Ready', listening: 'Listening', transcribing: 'Transcribing', understanding: 'Understanding', thinking: 'Thinking',
  searching: 'Searching', tools: 'Using tools', artifact: 'Building an artifact', streaming: 'Writing', completed: 'Done', failed: 'Failed', cancelled: 'Stopped',
}
const ORB: Record<BubbleState, OrbActivity> = {
  idle: 'idle', listening: 'listening', transcribing: 'understanding', understanding: 'understanding', thinking: 'thinking',
  searching: 'searching', tools: 'executing', artifact: 'generating', streaming: 'generating', completed: 'completed', failed: 'error', cancelled: 'idle',
}
const word = computed(() => WORDS[props.state])
</script>

<template>
  <button
    type="button"
    class="aib"
    :style="{ width: size + 'px', height: size + 'px' }"
    :aria-label="`${label || provider}: ${word}${elapsed ? ', ' + elapsed : ''}. Show activity`"
    :data-state="state"
    @click="emit('open')"
  >
    <ThinkingOrb :state="ORB[state]" :size="size" :provider="provider" :interactive="false" :label="label || provider" />
    <span class="mark" aria-hidden="true"><ProviderLogo :provider="provider" :size="Math.max(10, Math.round(size * 0.3))" /></span>
  </button>
</template>

<style scoped>
.aib {
  position: relative;
  display: inline-grid;
  flex: none;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
}
.aib :deep(.orb) {
  pointer-events: none;
}
.aib:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.mark {
  position: absolute;
  right: -2px;
  bottom: -2px;
  display: grid;
  place-items: center;
  padding: 2px;
  border-radius: 99px;
  background: var(--bg, var(--fill));
  box-shadow: 0 0 0 1px var(--sep);
}
</style>
