<script setup lang="ts">
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useFitnessUi, type FitnessView } from './store'

const fitness = useFitnessUi()
const options: { k: FitnessView; l: string }[] = [
  { k: 'library', l: 'Exercises' },
  { k: 'workout', l: 'Workout' },
  { k: 'history', l: 'History' },
]
</script>

<template>
  <div class="mx-auto w-full max-w-[410px] min-w-0">
    <SegmentedControl v-model="fitness.view" :options="options" label="Fitness view" />
  </div>
</template>
