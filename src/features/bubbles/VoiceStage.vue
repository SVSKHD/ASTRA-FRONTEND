<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/**
 * Voice stage (prototype `VoiceStage`): Bubbles plus a waveform that follows the
 * mic/assistant amplitude from VoiceBus, or a simulated one until a real voice
 * backend reports levels. `mini` is the compact version in the minimised bar.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useTheme } from '@/stores/theme'
import { hexA } from '@/lib/util'
import BubblesMascot from './BubblesMascot.vue'
import { VoiceBus } from './voiceBus'
import type { BubbleState } from './types'

const props = withDefaults(defineProps<{ st: BubbleState; mini?: boolean; size?: number }>(), { mini: false, size: 190 })
const theme = useTheme()
const amp = ref(0)
const vis = ref<number | null>(null)
const reduce = computed(() => !!(theme.still || theme.theme.staticBub))
const real = ref(VoiceBus.real)

let raf = 0
function stop() {
  cancelAnimationFrame(raf)
  raf = 0
}
watch(
  () => [props.st, reduce.value] as const,
  ([st, red]) => {
    stop()
    const live = st === 'speaking' || st === 'listening'
    if (!live && !VoiceBus.real) {
      amp.value = 0
      return
    }
    if (red && !VoiceBus.real) {
      amp.value = st === 'speaking' ? 0.5 : 0.2
      return
    }
    let lt = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      if (!document.hidden && t - lt > 33) {
        lt = t
        let a = 0
        real.value = VoiceBus.real
        if (VoiceBus.real) {
          a = st === 'speaking' ? VoiceBus.out : st === 'listening' ? VoiceBus.mic : 0
          vis.value = st === 'speaking' ? VoiceBus.vis : null
        } else {
          const x = (t - t0) / 1000
          if (st === 'speaking') a = Math.abs(Math.sin(x * 9.3) * 0.5 + Math.sin(x * 14.1 + 1) * 0.32 + Math.sin(x * 3.1) * 0.22)
          else if (st === 'listening') a = 0.2 + Math.abs(Math.sin(x * 4.7) * Math.sin(x * 1.3)) * 0.6
        }
        amp.value = Math.min(1, Math.max(0, a))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  },
  { immediate: true },
)
onBeforeUnmount(stop)

const live = computed(() => props.st === 'speaking' || props.st === 'listening')
const bars = computed(() => {
  const n = props.mini ? 12 : 32
  const a = amp.value
  return Array.from({ length: n }, (_, i) => {
    const v = live.value ? Math.max(0.08, a * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + a * 6)))) : 0.06
    return Math.round((props.mini ? 18 : 40) * v) + 4
  })
})
const barColor = computed(() => (props.st === 'listening' ? 'var(--ok)' : 'var(--accent)'))

const FLOAT = [[10, 68, 7, 0], [84, 60, 5, 1.2], [20, 24, 4, 2.1], [78, 18, 6, 0.6], [48, 82, 3.5, 1.7], [92, 38, 3, 2.6], [4, 44, 3, 3.1]]
const floats = computed(() =>
  FLOAT.map((b, i) => ({
    wrap: { left: b[0] + '%', top: b[1] + '%', animation: reduce.value ? 'none' : `bDrift ${(3 + i * 0.7).toFixed(1)}s ease-in-out ${-b[3]}s infinite` },
    dot: {
      width: b[2] * 2 + 'px',
      height: b[2] * 2 + 'px',
      background: `radial-gradient(circle at 32% 30%, rgba(255,255,255,.9) 0 12%, rgba(255,255,255,.08) 32%, ${hexA(theme.tint.rim[i % 3], 0.45)} 88%, transparent 100%)`,
      boxShadow: 'inset 0 0 0 .6px rgba(255,255,255,.6)',
      transform: `scale(${(1 + amp.value * 0.4).toFixed(2)})`,
      transition: 'transform .12s',
    },
  })),
)
const stageBg = computed(() => {
  const T0 = theme.tint
  return `radial-gradient(55% 65% at 50% 42%, color-mix(in oklch, var(--accent) ${Math.round(14 + amp.value * 16)}%, transparent), transparent 72%), radial-gradient(40% 50% at 12% 85%, ${hexA(T0.rim[0], 0.2)}, transparent 70%), radial-gradient(40% 50% at 88% 15%, ${hexA(T0.rim[1], 0.2)}, transparent 70%)`
})
const isMock = useMockAdapters()
</script>

<template>
  <div v-if="mini" class="flex items-center gap-2">
    <BubblesMascot :size="34" :state="st" :amp="amp" :vis="vis" />
    <div class="relative flex h-6 items-center justify-center gap-0.5">
      <span v-for="(hgt, i) in bars" :key="i" class="w-[3px] rounded-[3px] opacity-[.85]" :style="{ height: hgt + 'px', background: barColor, transition: 'height .08s' }" />
    </div>
  </div>
  <div v-else class="relative flex w-full flex-col items-center gap-1.5 overflow-hidden rounded-[22px] pb-1.5 pt-4" :style="{ background: stageBg }">
    <span v-for="(f, i) in floats" :key="'f' + i" class="pointer-events-none absolute" :style="f.wrap">
      <span class="block rounded-full" :style="f.dot" />
    </span>
    <span v-if="!real && isMock" class="absolute left-2.5 top-2 rounded-[9px] bg-fill px-2 py-0.5 text-[10.5px] font-semibold text-text2">Simulated audio</span>
    <BubblesMascot :size="size" :state="st" :amp="amp" :vis="vis" />
    <div class="relative flex h-12 items-center justify-center gap-[3px]">
      <span v-for="(hgt, i) in bars" :key="i" class="w-1 rounded-[3px] opacity-[.85]" :style="{ height: hgt + 'px', background: barColor, transition: 'height .08s' }" />
    </div>
  </div>
</template>
