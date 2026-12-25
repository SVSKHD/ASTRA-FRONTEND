<script setup lang="ts">
/** Player controls: reset, back, play / pause, forward, position, speed. Keyboard: Space plays, ← → step, Home resets (when the stage area has focus). */
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { SPEEDS, type Player } from './player'

const props = defineProps<{ p: Player; total: number }>()
const speeds = SPEEDS.map((s) => ({ k: s, l: `${s}×` }))
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
  if (e.key === ' ') props.p.toggle()
  else if (e.key === 'ArrowRight') props.p.next()
  else if (e.key === 'ArrowLeft') props.p.prev()
  else if (e.key === 'Home') props.p.reset()
  else return
  e.preventDefault()
}
defineExpose({ onKey })
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Simulation controls">
    <div class="flex items-center gap-1">
      <button class="icon-btn" aria-label="Back to the start" data-tip="Reset · Home" :disabled="p.index.value === 0" @click="p.reset()"><span class="ms text-[20px]">restart_alt</span></button>
      <button class="icon-btn" aria-label="Previous step" data-tip="Back · ←" :disabled="p.index.value === 0" @click="p.prev()"><span class="ms text-[20px]">skip_previous</span></button>
      <button class="btn btn-primary !h-9 !px-3" :aria-label="p.playing.value ? 'Pause' : 'Play'" data-tip="Space" @click="p.toggle()"><span class="ms text-[20px]">{{ p.playing.value ? 'pause' : 'play_arrow' }}</span>{{ p.playing.value ? 'Pause' : p.atEnd.value ? 'Replay' : 'Play' }}</button>
      <button class="icon-btn" aria-label="Next step" data-tip="Forward · →" :disabled="p.atEnd.value" @click="p.next()"><span class="ms text-[20px]">skip_next</span></button>
    </div>
    <label class="flex min-w-[140px] flex-1 items-center gap-2">
      <input type="range" class="w-full" style="accent-color: var(--accent)" :min="0" :max="Math.max(0, total - 1)" :value="p.index.value" aria-label="Step" @input="p.go(+($event.target as HTMLInputElement).value)" />
      <span class="w-[4.5em] text-right text-[.76em] tabular-nums text-text2">{{ p.index.value + 1 }} / {{ total }}</span>
    </label>
    <SegmentedControl v-model="p.speed.value" label="Speed" small :options="speeds" />
  </div>
</template>
