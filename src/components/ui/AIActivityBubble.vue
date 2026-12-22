<script setup lang="ts">
/**
 * The AI activity bubble: the responding provider's mark in a small glass orb, with dots orbiting
 * and particles travelling through it while it works. The state comes only from real events
 * (never a guess or an invented "reasoning" step):
 *   idle · listening · transcribing · understanding · thinking · searching · tools · artifact ·
 *   streaming · completed · failed · cancelled
 * Motion is CSS transform/opacity only, runs only while active, pauses when off-screen or the tab
 * is hidden, and becomes a still state (ring colour + label) with reduced motion. Fixed size: it
 * never shifts layout. Click opens the activity panel.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import ProviderLogo from './ProviderLogo.vue'

export type BubbleState =
  | 'idle' | 'listening' | 'transcribing' | 'understanding' | 'thinking' | 'searching' | 'tools'
  | 'artifact' | 'streaming' | 'completed' | 'failed' | 'cancelled'

const props = withDefaults(defineProps<{ provider: string; state: BubbleState; size?: number; label?: string; elapsed?: string }>(), { size: 44 })
const emit = defineEmits<{ open: [] }>()

const WORDS: Record<BubbleState, string> = {
  idle: 'Ready', listening: 'Listening', transcribing: 'Transcribing', understanding: 'Understanding', thinking: 'Thinking',
  searching: 'Searching', tools: 'Using tools', artifact: 'Building an artifact', streaming: 'Writing', completed: 'Done', failed: 'Failed', cancelled: 'Stopped',
}
const active = computed(() => !['idle', 'completed', 'failed', 'cancelled'].includes(props.state))
const word = computed(() => WORDS[props.state])

// pause the loop when nobody can see it
const root = ref<HTMLElement | null>(null)
const inView = ref(true)
const pageShown = ref(typeof document === 'undefined' || document.visibilityState !== 'hidden')
const visible = computed(() => inView.value && pageShown.value)
let io: IntersectionObserver | null = null
const onVis = () => (pageShown.value = document.visibilityState !== 'hidden')
onMounted(() => {
  if (typeof IntersectionObserver !== 'undefined' && root.value) {
    io = new IntersectionObserver(([e]) => (inView.value = e.isIntersecting))
    io.observe(root.value)
  }
  document.addEventListener('visibilitychange', onVis)
})
onBeforeUnmount(() => {
  io?.disconnect()
  document.removeEventListener('visibilitychange', onVis)
})
const PARTICLES = [0, 1, 2, 3, 4, 5]
</script>

<template>
  <button
    ref="root"
    type="button"
    class="aib"
    :class="[`p-${provider}`, `s-${state}`, { on: active, paused: !visible }]"
    :style="{ width: size + 'px', height: size + 'px' }"
    :aria-label="`${label || provider}: ${word}${elapsed ? ', ' + elapsed : ''}. Show activity`"
    :data-state="state"
    @click="emit('open')"
  >
    <span class="glow" aria-hidden="true" />
    <span class="core" aria-hidden="true"><ProviderLogo :provider="provider" :size="Math.round(size * 0.46)" /></span>
    <svg class="orbit" viewBox="0 0 44 44" aria-hidden="true">
      <circle class="track" cx="22" cy="22" r="19.5" />
      <g class="dots">
        <circle cx="22" cy="2.5" r="1.9" />
        <circle cx="41.5" cy="22" r="1.3" />
        <circle cx="22" cy="41.5" r="1" />
      </g>
    </svg>
    <span class="parts" aria-hidden="true">
      <i v-for="n in PARTICLES" :key="n" :style="{ '--n': n }" />
    </span>
    <span v-if="state === 'completed'" class="badge ok ms" aria-hidden="true">check</span>
    <span v-else-if="state === 'failed'" class="badge bad ms" aria-hidden="true">priority_high</span>
  </button>
</template>

<style scoped>
.aib {
  /* provider themes: --c1 main, --c2 / --c3 accents */
  --c1: var(--accent);
  --c2: var(--accent);
  --c3: var(--accent);
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  contain: layout paint;
}
.p-anthropic {
  --c1: #c8784f;
  --c2: #e8a27c;
  --c3: #b5643d;
}
.p-google {
  --c1: #4f8ef7;
  --c2: #a06cf0;
  --c3: #f6b73c;
}
.p-openai {
  --c1: var(--text);
  --c2: var(--text2);
  --c3: var(--text3);
}
.core {
  position: relative;
  z-index: 2;
  display: grid;
  width: 76%;
  height: 76%;
  place-items: center;
  border-radius: 50%;
  background: var(--glass-strong);
  box-shadow:
    inset 0 0 0 1px color-mix(in oklch, var(--c1) 35%, transparent),
    0 2px 10px -4px color-mix(in oklch, var(--c1) 60%, transparent);
}
.glow {
  position: absolute;
  inset: 6%;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in oklch, var(--c1) 45%, transparent) 0%, transparent 70%);
  opacity: 0;
  transition: opacity 0.4s;
}
.orbit {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.track {
  fill: none;
  stroke: color-mix(in oklch, var(--c1) 30%, transparent);
  stroke-width: 1;
  stroke-dasharray: 2 4;
  opacity: 0.5;
  transition: opacity 0.3s, stroke 0.3s;
}
.dots circle {
  fill: var(--c2);
  opacity: 0;
  transition: opacity 0.3s;
}
.dots circle:nth-child(2) {
  fill: var(--c1);
}
.dots circle:nth-child(3) {
  fill: var(--c3);
}
.dots {
  transform-origin: 22px 22px;
}
.parts {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.parts i {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 3px;
  height: 3px;
  margin: -1.5px;
  border-radius: 50%;
  background: var(--c2);
  opacity: 0;
}
.parts i:nth-child(3n) {
  background: var(--c3);
}
.parts i:nth-child(3n + 1) {
  background: var(--c1);
}
.badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  z-index: 3;
  display: grid;
  width: 16px;
  height: 16px;
  place-items: center;
  border-radius: 50%;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  animation: aib-pop 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.4);
}
.badge.ok {
  background: var(--ok);
}
.badge.bad {
  background: var(--bad);
}

/* ---- active states ---- */
.on .glow {
  opacity: 1;
  animation: aib-breathe 2.8s ease-in-out infinite;
}
.on .track {
  opacity: 0.9;
}
.on .dots circle {
  opacity: 0.95;
}
.on .dots {
  animation: aib-spin 3.2s linear infinite;
}
.on .parts i {
  animation: aib-drift 2.4s ease-in-out infinite;
  animation-delay: calc(var(--n) * -0.4s);
}
.s-thinking .dots,
.s-understanding .dots {
  animation-duration: 4.2s;
}
.s-searching .dots,
.s-tools .dots {
  animation-duration: 1.6s;
}
.s-tools .track {
  stroke-dasharray: 6 3;
}
.s-streaming .parts i {
  animation-name: aib-stream;
  animation-duration: 1.2s;
}
.s-artifact .parts i {
  animation-name: aib-gather;
  animation-duration: 1.6s;
}
.s-listening .glow {
  animation: aib-listen 1.1s ease-in-out infinite;
}
.s-listening .dots,
.s-transcribing .dots {
  animation-duration: 2.2s;
}
.s-failed .core {
  box-shadow: inset 0 0 0 1.5px var(--bad);
}
.s-cancelled .core {
  opacity: 0.7;
}
.paused * {
  animation-play-state: paused !important;
}

@keyframes aib-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes aib-breathe {
  0%,
  100% {
    transform: scale(0.92);
    opacity: 0.55;
  }
  50% {
    transform: scale(1.06);
    opacity: 1;
  }
}
@keyframes aib-listen {
  0%,
  100% {
    transform: scale(0.9);
    opacity: 0.5;
  }
  50% {
    transform: scale(1.14);
    opacity: 1;
  }
}
/* particles pass through the mark on a slanted path */
@keyframes aib-drift {
  0% {
    transform: rotate(calc(var(--n) * 60deg)) translateX(-20px) scale(0.4);
    opacity: 0;
  }
  45% {
    opacity: 0.9;
  }
  100% {
    transform: rotate(calc(var(--n) * 60deg)) translateX(20px) scale(1);
    opacity: 0;
  }
}
/* writing: particles leave toward the reading direction */
@keyframes aib-stream {
  0% {
    transform: translate(0, calc((var(--n) - 2.5) * 3px)) scale(0.5);
    opacity: 0;
  }
  30% {
    opacity: 1;
  }
  100% {
    transform: translate(26px, calc((var(--n) - 2.5) * 4px)) scale(1);
    opacity: 0;
  }
}
/* building: particles gather into the mark */
@keyframes aib-gather {
  0% {
    transform: rotate(calc(var(--n) * 60deg)) translateX(24px) scale(1);
    opacity: 0;
  }
  40% {
    opacity: 1;
  }
  100% {
    transform: rotate(calc(var(--n) * 60deg)) translateX(2px) scale(0.3);
    opacity: 0;
  }
}
@keyframes aib-pop {
  from {
    transform: scale(0.3);
  }
  to {
    transform: scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .aib *,
  .aib {
    animation: none !important;
  }
  .on .track {
    stroke: var(--c1);
    stroke-dasharray: none;
  }
  .parts {
    display: none;
  }
}
</style>
