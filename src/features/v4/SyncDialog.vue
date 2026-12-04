<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/** Connections: one status per integration, each checked independently. */
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useAuth } from '@/stores/auth'
import { useConnection } from '@/stores/connection'
import { useUi } from '@/stores/ui'

const ui = useUi()
const auth = useAuth()
const conn = useConnection()

function checkAll() {
  conn.rows.forEach((r) => r.key !== 'gcal' && r.key !== 'gmail' && conn.retry(r.key))
}
function previewExpiry() {
  ui.close('sync')
  auth.expire()
}
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog name="sync" label="Connections" size="M" max-width="560px" body-class="px-2.5 py-2">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-[18px] pr-3 pt-3.5">
        <span class="ms text-[24px] text-accent">cloud_sync</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Connections</span>
          <span class="text-[.74em] text-text2">{{ conn.summary.l }}{{ isMock ? ' · mock adapter' : ' · live from Aureon' }}</span>
        </div>
        <button class="h-8 cursor-pointer rounded-2xl border-0 bg-fill px-3 text-[.8em] font-semibold text-text" @click="checkAll">Check all</button>
        <button aria-label="Close" data-tip="Close" class="sync-close" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div v-for="r in conn.rows" :key="r.key" class="flex items-center gap-3 border-b border-sep px-2 py-2.5">
      <span class="ms text-[22px] text-text2">{{ r.i }}</span>
      <div class="flex min-w-0 flex-1 flex-col gap-px">
        <span class="text-[.9em] font-semibold">{{ r.l }}</span>
        <span class="text-[.74em] text-text2 [text-wrap:pretty]">{{ r.sub }}</span>
        <code class="font-mono text-[.7em] text-text3">{{ r.ep }}</code>
      </div>
      <span class="flex items-center gap-1.5 whitespace-nowrap text-[.76em]">
        <span class="h-2 w-2 rounded-full" :style="{ background: r.dot, animation: r.st === 'syncing' ? 'bPulse 1s ease-in-out infinite' : 'none' }" />{{ r.sl }}
      </span>
      <button v-if="r.canRetry" class="h-[30px] flex-none cursor-pointer rounded-[15px] border-0 bg-fill px-3 text-[.78em] font-semibold text-text" @click="conn.retry(r.key)">
        {{ r.retryL }}
      </button>
    </div>

    <template #footer>
      <div class="flex w-full flex-col gap-2.5">
        <span class="text-[.76em] leading-normal text-text2 [text-wrap:pretty]">Background sync runs on Aureon’s scheduler, so closing this tab doesn’t stop it. If an integration is down, the rest of the workspace keeps working.</span>
        <div class="flex flex-wrap items-center gap-2.5">
          <button
            role="switch"
            :aria-checked="conn.offline"
            class="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[.8em] text-text2"
            @click="conn.offline = !conn.offline"
          >
            <span class="relative h-[22px] w-9 flex-none rounded-[11px] border border-line" :style="{ background: conn.offline ? 'var(--accent)' : 'var(--glass-strong)' }">
              <span class="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200" :style="{ transform: `translateX(${conn.offline ? 16 : 0}px)` }" />
            </span>
            Preview backend offline
          </button>
          <span class="flex-1" />
          <button class="cursor-pointer border-0 bg-transparent p-0 text-[.8em] text-text2" @click="previewExpiry">Preview session expiry</button>
        </div>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.sync-close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.sync-close:hover {
  background: var(--hover);
}
</style>
