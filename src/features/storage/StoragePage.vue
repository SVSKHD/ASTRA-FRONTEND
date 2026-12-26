<script setup lang="ts">
/**
 * /storage: the Storage Manager (admin only). Everything shown was measured by the server's
 * storage agent; this page never deletes on its own and has no shortcut around the review dialog.
 */
import { computed, nextTick, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegTabs from '@/features/v4/SegTabs.vue'
import { NEEDS_STORAGE } from '@/services/storage'
import { useAuth } from '@/stores/auth'
import CleanupPane from './CleanupPane.vue'
import FoldersPane from './FoldersPane.vue'
import LibraryPane from './LibraryPane.vue'
import OverviewPane from './OverviewPane.vue'
import StateBox from './StateBox.vue'
import { agentNote, fmtAge } from './format'
import { useStorageRoute } from './route'
import { useStorage, type StorageSection } from './store'

const auth = useAuth()
const st = useStorage()
const { leave } = useStorageRoute()
watch(() => auth.isAdmin, (a) => a && void st.loadOverview(), { immediate: true })

const TABS: { k: StorageSection; l: string }[] = [
  { k: 'overview', l: 'Overview' },
  { k: 'folders', l: 'Folders' },
  { k: 'library', l: 'Library' },
  { k: 'cleanup', l: 'Cleanup' },
]
const agent = computed(() => st.data?.agent ?? null)
const note = computed(() => (agent.value ? agentNote(agent.value.state, agent.value.age_seconds) : null))
/** a state that replaces the whole page */
const blocked = computed(() => {
  if (!auth.isAdmin || st.forbidden) return { icon: 'lock', title: 'Admins only', text: 'Only an admin can open Storage.' }
  if (st.needsUpdate) return { icon: 'system_update', title: 'Needs a server update', text: NEEDS_STORAGE }
  if (st.notConnected) return { icon: 'cloud_off', title: 'Storage needs your Aureon server', text: 'Sign in to an account connected to Aureon to see its disks.' }
  return null
})
const scroller = ref<InstanceType<typeof ScrollArea> | null>(null)
watch(
  () => [st.section, st.cleanup, st.folder],
  async () => {
    await nextTick()
    if (scroller.value?.el) scroller.value.el.scrollTop = 0
  },
)
</script>

<template>
  <div class="mx-auto flex h-full max-w-[1100px] flex-col gap-2">
    <header class="flex h-[60px] flex-none items-center gap-2.5">
      <button type="button" class="icon-btn flex-none" aria-label="Back to workspace" data-tip="Back" data-test="back" @click="leave"><span class="ms text-[22px]">arrow_back</span></button>
      <h1 class="m-0 min-w-0 flex-1 truncate text-[1.45em] font-[680] tracking-[-.02em]">Storage</h1>
      <span v-if="agent?.state === 'ok'" class="text-[.78em] text-text2" data-test="agent-ok">Scanned {{ fmtAge(agent.age_seconds) }} ago</span>
      <button v-if="!blocked" type="button" class="icon-btn flex-none" aria-label="Refresh" data-tip="Refresh" @click="st.refresh()"><span class="ms text-[21px]">refresh</span></button>
    </header>

    <main class="glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-r1">
      <div v-if="blocked" class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center" role="status" data-test="blocked">
        <span class="ms text-[36px] text-text3" aria-hidden="true">{{ blocked.icon }}</span>
        <p class="m-0 font-[650]">{{ blocked.title }}</p>
        <p class="m-0 text-[.9em] text-text2">{{ blocked.text }}</p>
      </div>
      <template v-else>
        <div class="flex flex-none justify-center border-b border-sep px-3 py-2.5"><SegTabs v-model="st.section" :options="TABS" label="Storage sections" /></div>
        <ScrollArea ref="scroller" content-class="flex flex-col gap-4 p-3 pb-8 md:p-5">
          <div v-if="note" class="flex items-start gap-2 rounded-r2 px-3 py-2.5 text-[.88em]" :style="{ background: `color-mix(in oklch, ${agent?.state === 'missing' ? 'var(--bad)' : 'var(--warn)'} 14%, transparent)` }" role="alert" data-test="agent-note">
            <span class="ms text-[19px]" :class="agent?.state === 'missing' ? 'text-bad' : 'text-warn'" aria-hidden="true">{{ agent?.state === 'missing' ? 'cloud_off' : 'schedule' }}</span>{{ note }}
          </div>
          <StateBox v-if="st.section === 'overview'" :state="st.overview" what="the overview" empty="Nothing measured yet." @retry="st.loadOverview">
            <OverviewPane v-if="st.data" :data="st.data" />
          </StateBox>
          <FoldersPane v-else-if="st.section === 'folders'" />
          <LibraryPane v-else-if="st.section === 'library'" />
          <CleanupPane v-else />
        </ScrollArea>
      </template>
    </main>
  </div>
</template>
