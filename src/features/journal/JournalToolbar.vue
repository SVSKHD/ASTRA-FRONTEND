<script setup lang="ts">
/** Journal toolbar: the period (swipe or tap), search and a new trade. */
import { computed, watchEffect } from 'vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { tabHeader } from '@/components/shell/header'
import { useActions } from '@/features/actions'
import { useJournal } from './store'
import type { Range } from './engine'

const j = useJournal()
const act = useActions()
const range = computed({ get: () => j.range, set: (v: Range) => (j.range = v) })
const RANGES: { k: Range; l: string }[] = [
  { k: 'week', l: 'Week' },
  { k: 'month', l: 'Month' },
  { k: 'year', l: 'Year' },
  { k: 'all', l: 'All' },
]
const TITLE: Record<Range, string> = { week: 'This week', month: 'This month', year: 'This year', all: 'All trades' }
watchEffect(() => (tabHeader.journal.title = TITLE[j.range]))
</script>

<template>
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
    <SegPills v-model="range" :options="RANGES" label="Journal period" track-class="w-max" btn-class="px-3 text-[.82em]" />
  </div>
  <button class="btn btn-primary flex-none" :disabled="!j.ready" data-new-trade @click="act.newTrade()"><span class="ms text-[18px]">add</span>Trade</button>
</template>
