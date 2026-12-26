<script setup lang="ts">
/**
 * /observatory: the Agent Observatory. What needs attention and the live runs, AI usage, plugin
 * reuse, recommendations, failures and runtime resources. Every value is Aureon's; unknown stays
 * unknown. Controls, live tracing and approvals are the runtime workspace's and the inbox's own.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SegTabs from '@/features/v4/SegTabs.vue'
import { useUi } from '@/stores/ui'
import AiUsagePane from './AiUsagePane.vue'
import FailuresPane from './FailuresPane.vue'
import LivePane from './LivePane.vue'
import RecommendationsPane from './RecommendationsPane.vue'
import ResourcesPane from './ResourcesPane.vue'
import ReusePane from './ReusePane.vue'
import { useObservatoryRoute } from './route'
import { useObservatory, type ObsPeriod, type ObsSection } from './store'

const obs = useObservatory()
const ui = useUi()
const { leave } = useObservatoryRoute()

const TABS: { k: ObsSection; l: string }[] = [
  { k: 'live', l: 'Live' },
  { k: 'usage', l: 'AI usage' },
  { k: 'reuse', l: 'Reuse' },
  { k: 'recommendations', l: 'Recommendations' },
  { k: 'failures', l: 'Failures' },
  { k: 'resources', l: 'Resources' },
]
const PERIODS: { k: ObsPeriod; l: string }[] = [
  { k: '24h', l: '24 h' },
  { k: '7d', l: '7 days' },
  { k: '30d', l: '30 days' },
  { k: 'all', l: 'All' },
]
const section = computed({ get: () => obs.section, set: (s: ObsSection) => (obs.section = s) })
const period = computed({ get: () => obs.period, set: (p: ObsPeriod) => void obs.setPeriod(p) })
watch(() => obs.section, (s) => void obs.loadSection(s), { immediate: true })

const scroller = ref<InstanceType<typeof ScrollArea> | null>(null)
watch(
  () => obs.section,
  async () => {
    await nextTick()
    if (scroller.value?.el) scroller.value.el.scrollTop = 0
  },
)
// leaving the page stops the open run's live polling
onBeforeUnmount(() => obs.closeRun())
</script>

<template>
  <div class="mx-auto flex h-full max-w-[1240px] flex-col gap-2" data-test="observatory">
    <header class="flex h-[60px] flex-none items-center gap-2.5">
      <button type="button" class="icon-btn flex-none" aria-label="Back to workspace" data-tip="Back" data-test="back" @click="leave"><span class="ms text-[22px]">arrow_back</span></button>
      <h1 class="m-0 min-w-0 flex-1 truncate text-[1.45em] font-[680] tracking-[-.02em]">Agent Observatory</h1>
      <button type="button" class="icon-btn flex-none" aria-label="Refresh" data-tip="Refresh" data-test="refresh" @click="obs.refresh()"><span class="ms text-[21px]">refresh</span></button>
    </header>

    <main class="glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-r1">
      <div class="flex flex-none flex-wrap items-center justify-center gap-2 border-b border-sep px-3 py-2.5">
        <div class="max-w-full overflow-x-auto [scrollbar-width:none]"><SegTabs v-model="section" :options="TABS" label="Observatory sections" /></div>
        <SegmentedControl v-if="section !== 'live'" v-model="period" :options="PERIODS" label="Period" small data-test="period" />
      </div>
      <LivePane v-if="section === 'live'" />
      <ScrollArea v-else ref="scroller" :content-class="ui.mobile ? 'flex flex-col gap-4 p-3 pb-8' : 'flex flex-col gap-4 p-5 pb-8'">
        <AiUsagePane v-if="section === 'usage'" />
        <ReusePane v-else-if="section === 'reuse'" />
        <RecommendationsPane v-else-if="section === 'recommendations'" />
        <FailuresPane v-else-if="section === 'failures'" />
        <ResourcesPane v-else />
      </ScrollArea>
    </main>
  </div>
</template>
