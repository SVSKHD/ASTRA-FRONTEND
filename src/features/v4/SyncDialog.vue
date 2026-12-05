<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { STAGE_FALLBACK, deploysService, type DeployLog, type Progress } from '@/services/deploys'
import { devopsService, type DeployRow } from '@/services/devops'
import { useMockAdapters } from '@/api/client'
/** Connections: one status per integration, each checked independently. */
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useAuth } from '@/stores/auth'
import { useConnection } from '@/stores/connection'
import { useUi } from '@/stores/ui'
import { useSyncLog } from '@/stores/syncLog'

const props = defineProps<{ /** opened from the deploy notice: show this run's stages and log */ deployRun?: number }>()
const ui = useUi()
const syncLog = useSyncLog()
const auth = useAuth()
const conn = useConnection()

function checkAll() {
  conn.rows.forEach((r) => r.key !== 'gcal' && r.key !== 'gmail' && conn.retry(r.key))
  void loadDeploys()
}
function previewExpiry() {
  ui.close('sync')
  auth.expire()
}
const isMock = useMockAdapters()

/** Production: the latest deployments Aureon recorded (read when this dialog opens). */
const deploys = ref<DeployRow[] | null>(null)
const deployErr = ref('')
async function loadDeploys() {
  if (isMock) return
  try {
    deploys.value = await devopsService.deployments(5)
    deployErr.value = ''
  } catch (e) {
    deployErr.value = (e as { status?: number }).status === 403 ? 'Admin only' : (e as Error).message || 'Couldn’t load deployments'
  }
}
onMounted(loadDeploys)

/** The followed deploy: stages and log, re-read every 4 s while it runs. */
const run = ref<Progress | null>(null)
const log = ref<DeployLog | null>(null)
const runErr = ref('')
let runTimer: ReturnType<typeof setTimeout> | undefined
async function loadRun() {
  if (props.deployRun == null || isMock) return
  try {
    const [p, l] = await Promise.all([deploysService.progress(props.deployRun), deploysService.logs(props.deployRun).catch(() => null)])
    run.value = p
    log.value = l
    runErr.value = ''
  } catch (e) {
    runErr.value = (e as { status?: number }).status === 403 ? 'Admin only' : (e as Error).message || 'Couldn’t load the deploy'
  }
  clearTimeout(runTimer)
  if (run.value?.outcome === 'running' || log.value?.running) runTimer = setTimeout(loadRun, 4000)
}
onMounted(loadRun)
onBeforeUnmount(() => clearTimeout(runTimer))
const STAGE_DOT = { succeeded: 'var(--ok)', running: 'var(--accent)', failed: 'var(--bad)', skipped: 'var(--text3)', pending: 'var(--fill)' }
const logEl = ref<HTMLElement | null>(null)
const logText = computed(() => log.value?.text ?? '')
const open = (u: string) => window.open(u, '_blank', 'noopener')
const DOT = { ok: 'var(--ok)', running: 'var(--accent)', bad: 'var(--bad)', unknown: 'var(--text3)' }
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

    <!-- this device's save / delete history (kept across reloads) -->
    <button v-if="!isMock" class="flex w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-sep bg-transparent px-2 py-2.5 text-left text-text hover:bg-hover" @click="ui.open('syncLog')">
      <span class="ms text-[22px] text-text2">manage_history</span>
      <div class="flex min-w-0 flex-1 flex-col gap-px">
        <span class="text-[.9em] font-semibold">Sync activity</span>
        <span class="text-[.74em] text-text2">What this device saved and deleted, and anything that came back</span>
      </div>
      <span v-if="syncLog.cameBack" class="rounded-full px-2 py-0.5 text-[.72em] font-[650]" style="color: var(--warn); background: color-mix(in srgb, var(--warn) 14%, transparent)">{{ syncLog.cameBack }} came back</span>
      <span class="ms text-[20px] text-text3">chevron_right</span>
    </button>

    <!-- Opened from the deploy notice: the run's stages and log, as the host reported them -->
    <template v-if="!isMock && deployRun != null">
      <div class="px-2 pb-1 pt-3.5 text-[.8em] font-[650] text-text2">Deploy #{{ deployRun }}</div>
      <div v-if="runErr" class="px-2 pb-2 text-[.78em] text-text3">{{ runErr }}</div>
      <div v-else-if="!run" class="px-2 pb-2 text-[.78em] text-text3">Loading…</div>
      <template v-else>
        <div v-for="st in run.stages" :key="st.name" class="flex items-center gap-2.5 px-2 py-1 text-[.82em]">
          <span class="h-2 w-2 flex-none rounded-full" :style="{ background: STAGE_DOT[st.status] }" />
          <span class="flex-1 truncate">{{ st.label || STAGE_FALLBACK[st.name] }}</span>
          <span class="text-text3">{{ st.status }}{{ st.duration_ms != null ? ' · ' + Math.round(st.duration_ms / 1000) + 's' : '' }}</span>
        </div>
        <pre
          v-if="logText"
          ref="logEl"
          class="mx-2 mt-2 max-h-[240px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-fill p-2 font-mono text-[.7em] leading-snug text-text2"
        >{{ logText }}</pre>
        <div v-else class="px-2 pt-1 text-[.76em] text-text3">No log reported for this deploy.</div>
        <div v-if="log?.truncated" class="px-2 pt-1 text-[.7em] text-text3">Showing the end of the log.</div>
      </template>
      <code class="block px-2 pt-1.5 font-mono text-[.7em] text-text3">GET /api/v1/github/actions/monitor/deploys/{{ deployRun }}/progress · /logs</code>
    </template>

    <!-- Production: deployments from Aureon's DevOps collector -->
    <template v-if="!isMock">
      <div class="px-2 pb-1 pt-3.5 text-[.8em] font-[650] text-text2">Deployments</div>
      <div v-if="deployErr || (deploys && !deploys.length)" class="px-2 pb-2 text-[.78em] text-text3">{{ deployErr || 'No deployments recorded yet.' }}</div>
      <div v-else-if="!deploys" class="px-2 pb-2 text-[.78em] text-text3">Loading…</div>
      <div
        v-for="d in deploys || []"
        :key="d.id"
        class="flex items-center gap-3 border-b border-sep px-2 py-2.5"
        :class="d.url ? 'cursor-pointer hover:bg-hover' : ''"
        @click="d.url && open(d.url)"
      >
        <span class="ms text-[22px] text-text2">rocket_launch</span>
        <div class="flex min-w-0 flex-1 flex-col gap-px">
          <span class="truncate text-[.9em] font-semibold">{{ d.title }}</span>
          <span class="truncate text-[.74em] text-text2">{{ d.sub }}</span>
        </div>
        <span class="flex items-center gap-1.5 whitespace-nowrap text-[.76em]"><span class="h-2 w-2 rounded-full" :style="{ background: DOT[d.st] }" />{{ d.when }}</span>
      </div>
      <code class="block px-2 pt-1.5 font-mono text-[.7em] text-text3">GET /api/v1/devops/deployments</code>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2.5">
        <span class="text-[.76em] leading-normal text-text2 [text-wrap:pretty]">{{ isMock ? 'Background sync runs on Aureon’s scheduler, so closing this tab doesn’t stop it. If an integration is down, the rest of the workspace keeps working.' : 'Each row is read live from Aureon. If one integration is down, the rest of the workspace keeps working.' }}</span>
        <div v-if="isMock" class="flex flex-wrap items-center gap-2.5">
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
