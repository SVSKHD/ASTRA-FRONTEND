<script setup lang="ts">
/** Learning toolbar: the sections (with the keyboard, like every tab row) and settings. */
import { computed, watchEffect } from 'vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { useUi } from '@/stores/ui'
import { tabHeader } from '@/components/shell/header'
import { SECTIONS, useLearning, type LearningSection } from './store'

const ui = useUi()
const L = useLearning()
const section = computed({ get: () => L.section, set: (v: LearningSection) => (L.section = v) })
const OPTIONS = SECTIONS.map((s) => ({ k: s.k, l: s.l }))
watchEffect(() => (tabHeader.learning.title = SECTIONS.find((s) => s.k === L.section)?.l ?? 'Learning'))
</script>

<template>
  <div class="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
    <SegPills v-model="section" :options="OPTIONS" label="Learning sections" track-class="w-max" btn-class="px-3 text-[.82em]" />
  </div>
  <button class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-text2 hover:bg-hover" aria-label="Learning settings" data-tip="Revision, AI, export and delete" @click="ui.open('learnSettings')">
    <span class="ms text-[20px]">tune</span>
  </button>
</template>
