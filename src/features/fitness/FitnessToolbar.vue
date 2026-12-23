<script setup lang="ts">
/** Fitness toolbar: the sections (with the keyboard, like every tab row) and settings. */
import { computed, watchEffect } from 'vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { useUi } from '@/stores/ui'
import { tabHeader } from '@/components/shell/header'
import { useFitness, type FitnessSection } from './store'

const ui = useUi()
const fit = useFitness()
const section = computed({ get: () => fit.section, set: (v: FitnessSection) => (fit.section = v) })
const SECTIONS = computed(() => [
  { k: 'today' as const, l: 'Today' },
  { k: 'library' as const, l: 'Library' },
  { k: 'plan' as const, l: 'Plan' },
  { k: 'workout' as const, l: fit.active ? 'Workout •' : 'Workout' },
  { k: 'history' as const, l: 'History' },
  { k: 'body' as const, l: 'Body' },
])
watchEffect(() => (tabHeader.fitness.title = SECTIONS.value.find((s) => s.k === fit.section)?.l.replace(' •', '') ?? 'Fitness'))
</script>

<template>
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
    <SegPills v-model="section" :options="SECTIONS" label="Fitness sections" track-class="w-max" btn-class="px-3 text-[.82em]" />
  </div>
  <button class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-text2 hover:bg-hover" aria-label="Fitness settings" data-tip="Units, AI, export and delete" @click="ui.open('fitSettings')">
    <span class="ms text-[20px]">tune</span>
  </button>
</template>
