<script setup lang="ts">
/** History: every finished workout, newest first; open one to see, edit or delete it. */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { relDate } from '@/lib/date'
import { useFitness } from '../store'
import { elapsedSeconds, fmtDuration } from '../engine'

const ui = useUi()
const fit = useFitness()
const months = computed(() => {
  const m = new Map<string, typeof fit.history>()
  for (const s of fit.history) {
    const k = s.started_at.slice(0, 7)
    m.set(k, [...(m.get(k) ?? []), s])
  }
  return [...m.entries()]
})
const monthLabel = (k: string) => new Date(k + '-15T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-3 p-3 pb-10 md:p-4">
    <p v-if="!fit.history.length" class="m-0 flex flex-col items-center gap-2 py-12 text-center text-text3">
      <span class="ms text-[40px]">history</span>
      <span class="font-semibold text-text2">No finished workouts yet</span>
      <span class="text-[.86em]">Finish a workout and it appears here, with every set.</span>
    </p>
    <section v-for="[k, list] in months" :key="k" class="flex flex-col gap-1" :aria-label="monthLabel(k)">
      <span class="label">{{ monthLabel(k) }} · {{ list.length }} workout{{ list.length === 1 ? '' : 's' }}</span>
      <button v-for="s in list" :key="s.id" class="hrow" @click="ui.open('fitSession', { id: s.id })">
        <span class="ms text-[20px]" :class="s.status === 'completed' ? 'text-ok' : 'text-text3'">{{ s.status === 'completed' ? 'check_circle' : 'cancel' }}</span>
        <span class="flex min-w-0 flex-1 flex-col text-left">
          <span class="truncate font-[600]">{{ s.name }}</span>
          <span class="text-[.78em] text-text2">{{ relDate(s.started_at.slice(0, 10)) }} · {{ new Date(s.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }} · {{ fmtDuration(elapsedSeconds(s, Date.now())) }}{{ s.status === 'abandoned' ? ' · discarded' : '' }}</span>
        </span>
        <span class="ms text-[20px] text-text3">chevron_right</span>
      </button>
    </section>
    <button v-if="fit.history.length < fit.historyTotal" class="chip mx-auto" @click="fit.loadMoreHistory()">Show more</button>
  </ScrollArea>
</template>

<style scoped>
.hrow {
  display: flex;
  min-height: 58px;
  align-items: center;
  gap: 12px;
  padding: 6px 8px;
  border: 0;
  border-bottom: 1px solid var(--sep);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.hrow:hover {
  background: var(--hover);
  border-radius: 10px;
}
</style>
