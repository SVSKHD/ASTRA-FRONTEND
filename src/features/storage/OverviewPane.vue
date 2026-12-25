<script setup lang="ts">
/** Overview: both disks, alerts, who uses the space, growth, and the alert settings. */
import { computed, reactive, ref, watch } from 'vue'
import FitChart from '@/features/fitness/FitChart.vue'
import type { StorageConfig, StorageDisk, StorageOverview } from '@/services/storage.types'
import { useUi } from '@/stores/ui'
import { categoryLabel, configError, diskLabel, fmtBytes, historyPoints } from './format'
import { useStorage } from './store'

const props = defineProps<{ data: StorageOverview }>()
const ui = useUi()
const st = useStorage()

const share = (n: number | null, d: StorageDisk) => (n != null && d.total_bytes ? Math.max(0, Math.min(100, (n / d.total_bytes) * 100)) : 0)
function usedColor(d: StorageDisk) {
  const levels = props.data.alerts.filter((a) => a.disk === d.id).map((a) => a.level)
  return levels.includes('critical') ? 'var(--bad)' : levels.length ? 'var(--warn)' : 'var(--accent)'
}
const HEALTH = {
  ok: { t: 'Healthy', c: 'var(--ok)', i: 'check_circle' },
  failing: { t: 'Failing', c: 'var(--bad)', i: 'error' },
  none: { t: 'Health unknown', c: 'var(--text2)', i: 'help' },
}
const health = (d: StorageDisk) => HEALTH[d.health ?? 'none']

/** largest first; unknown sizes last, never treated as empty */
const consumers = computed(() => [...props.data.consumers].sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1)))
const top = computed(() => Math.max(1, ...consumers.value.map((c) => c.bytes ?? 0)))
const growth = computed(() => props.data.disks.map((d) => ({ d, points: historyPoints(props.data.history, d.id) })))
const docker = computed<[string, number | null][] | null>(() => {
  const k = props.data.docker
  return k && [['Images', k.images_bytes], ['Build cache', k.build_cache_bytes], ['Volumes', k.volumes_bytes], ['Containers', k.containers_bytes]]
})

// --- settings ---
const KEYS = ['warn_percent', 'critical_percent', 'retention_days'] as const
const c = reactive<StorageConfig>({ ...props.data.config })
const saving = ref(false)
const saveErr = ref('')
const same = (x: StorageConfig) => KEYS.every((k) => c[k] === x[k])
const dirty = computed(() => !same(props.data.config))
// a refresh updates the fields unless they are being edited
watch(
  () => props.data.config,
  (now, was) => {
    if (same(was)) Object.assign(c, now)
  },
)
const invalid = computed(() => configError(c))
async function save() {
  if (invalid.value || !dirty.value || saving.value) return
  saving.value = true
  saveErr.value = ''
  try {
    Object.assign(c, await st.saveConfig({ warn_percent: c.warn_percent, critical_percent: c.critical_percent, retention_days: c.retention_days }))
    ui.toast('Storage settings saved')
  } catch (e) {
    saveErr.value = e instanceof Error ? e.message : 'Couldn’t save.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <ul v-if="data.alerts.length" class="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Alerts" data-test="alerts">
      <li v-for="(a, i) in data.alerts" :key="i" class="flex items-start gap-2 rounded-r2 px-3 py-2.5 text-[.88em]" :style="{ background: `color-mix(in oklch, ${a.level === 'critical' ? 'var(--bad)' : 'var(--warn)'} 14%, transparent)` }">
        <span class="ms text-[19px]" :class="a.level === 'critical' ? 'text-bad' : 'text-warn'" aria-hidden="true">{{ a.level === 'critical' ? 'error' : 'warning' }}</span>
        <span><b class="font-[640]">{{ diskLabel(a.disk) }} {{ a.level }}.</b> {{ a.message }}</span>
      </li>
    </ul>

    <section class="grid gap-3 md:grid-cols-2" aria-label="Disks">
      <p v-if="!data.disks.length" class="m-0 text-[.86em] text-text2">No disk has been measured yet.</p>
      <article v-for="d in data.disks" :key="d.id" class="flex flex-col gap-3 rounded-r2 bg-fill p-4" :data-disk="d.id">
        <div class="flex items-start gap-2">
          <span class="ms text-[22px] text-text2" aria-hidden="true">{{ d.id === 'ssd' ? 'memory' : 'hard_drive' }}</span>
          <span class="min-w-0 flex-1"><span class="block font-[660]">{{ d.label }}</span><span class="block truncate font-mono text-[.74em] text-text2">{{ d.mount }}</span></span>
          <span class="flex items-center gap-1 text-[.78em] font-semibold" :style="{ color: health(d).c }"><span class="ms text-[16px]" aria-hidden="true">{{ health(d).i }}</span>{{ health(d).t }}</span>
        </div>
        <div class="flex items-baseline gap-2">
          <span class="text-[1.5em] font-[680] tabular-nums" data-test="percent">{{ d.percent == null ? 'unknown' : `${Math.round(d.percent)}%` }}</span>
          <span class="text-[.86em] text-text2">used of {{ fmtBytes(d.total_bytes) }}</span>
        </div>
        <div class="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-hover" aria-hidden="true">
          <span :style="{ width: share(d.used_bytes, d) + '%', background: usedColor(d) }" />
          <span :style="{ width: share(d.reserved_bytes, d) + '%', background: 'var(--text3)' }" />
        </div>
        <dl class="m-0 grid grid-cols-3 gap-2 text-[.84em]">
          <div><dt class="flex items-center gap-1.5 text-text2"><i class="dot" :style="{ background: usedColor(d) }" />Used</dt><dd class="m-0 font-[620] tabular-nums" data-field="used">{{ fmtBytes(d.used_bytes) }}</dd></div>
          <div><dt class="flex items-center gap-1.5 text-text2"><i class="dot free" />Available</dt><dd class="m-0 font-[620] tabular-nums" data-field="available">{{ fmtBytes(d.available_bytes) }}</dd></div>
          <div><dt class="flex items-center gap-1.5 text-text2"><i class="dot" style="background: var(--text3)" />Reserved</dt><dd class="m-0 font-[620] tabular-nums" data-field="reserved">{{ fmtBytes(d.reserved_bytes) }}</dd></div>
        </dl>
      </article>
    </section>

    <section class="flex flex-col gap-2" aria-label="Who uses the space">
      <h2 class="m-0 text-[1.02em] font-[660]">Who uses the space</h2>
      <p v-if="!consumers.length" class="m-0 text-[.86em] text-text2">Nothing measured yet.</p>
      <ul v-else class="m-0 flex list-none flex-col p-0">
        <li v-for="x in consumers" :key="x.id" class="flex items-center gap-3 border-b border-sep py-2 last:border-0" :data-consumer="x.id">
          <span class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="flex min-w-0 items-center gap-1.5"><span class="truncate text-[.92em] font-[600]">{{ x.label }}</span><span v-if="x.protected" class="ms text-[16px] text-text3" role="img" aria-label="Protected" data-tip="Protected">lock</span></span>
            <span class="h-1.5 overflow-hidden rounded-full bg-hover" aria-hidden="true"><span class="block h-full rounded-full bg-accent" :style="{ width: ((x.bytes ?? 0) / top) * 100 + '%' }" /></span>
            <span class="text-[.76em] text-text2">{{ diskLabel(x.disk) }} · {{ categoryLabel(x.category) }}<template v-if="x.note"> · {{ x.note }}</template></span>
          </span>
          <span class="flex-none text-[.88em] tabular-nums" :class="x.bytes == null ? 'text-text2' : 'font-[620]'" data-test="consumer-size">{{ fmtBytes(x.bytes) }}</span>
          <button v-if="x.service" type="button" class="icon-btn" :aria-label="`Show files of ${x.service}`" data-tip="Show files" @click="st.openLibrary(x.service)"><span class="ms text-[20px]">chevron_right</span></button>
          <span v-else class="w-[34px] flex-none" />
        </li>
      </ul>
    </section>

    <section v-if="docker" class="flex flex-col gap-2" aria-label="Docker">
      <h2 class="m-0 text-[1.02em] font-[660]">Docker</h2>
      <dl class="m-0 grid grid-cols-2 gap-2 text-[.86em] sm:grid-cols-4">
        <div v-for="[k, v] in docker" :key="k" class="rounded-r3 bg-fill px-3 py-2"><dt class="text-text2">{{ k }}</dt><dd class="m-0 font-[620] tabular-nums">{{ fmtBytes(v) }}</dd></div>
      </dl>
      <p class="m-0 text-[.78em] text-text2">These overlap, so don’t add them up.</p>
    </section>

    <section class="flex flex-col gap-2" aria-label="Growth">
      <h2 class="m-0 text-[1.02em] font-[660]">Growth</h2>
      <div class="grid gap-4 md:grid-cols-2">
        <div v-for="g in growth" :key="g.d.id" class="flex min-w-0 flex-col gap-1" :data-growth="g.d.id">
          <span class="text-[.82em] text-text2">{{ g.d.label }}, GiB used</span>
          <FitChart v-if="g.points.length >= 2" kind="line" :zero="false" :points="g.points" :title="`${g.d.label}: space used over time`" />
          <p v-else class="m-0 rounded-r2 bg-fill px-3 py-6 text-center text-[.84em] text-text2">Not enough history yet.</p>
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-2" aria-label="Alerts and trash settings">
      <h2 class="m-0 text-[1.02em] font-[660]">Alerts and trash</h2>
      <form class="grid gap-3 sm:grid-cols-3" @submit.prevent="save">
        <label class="flex flex-col gap-1.5"><span class="label">Warn when a disk is over (%)</span><input v-model.number="c.warn_percent" type="number" inputmode="numeric" min="50" max="98" class="field" data-test="warn" /></label>
        <label class="flex flex-col gap-1.5"><span class="label">Critical over (%)</span><input v-model.number="c.critical_percent" type="number" inputmode="numeric" min="51" max="99" class="field" data-test="critical" /></label>
        <label class="flex flex-col gap-1.5"><span class="label">Keep trash for (days)</span><input v-model.number="c.retention_days" type="number" inputmode="numeric" min="1" max="365" class="field" data-test="retention" /></label>
        <div class="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button type="submit" class="btn btn-primary" :disabled="!dirty || !!invalid || saving" data-test="save-config">{{ saving ? 'Saving…' : 'Save' }}</button>
          <span v-if="dirty && invalid" class="text-[.82em] text-bad" role="alert">{{ invalid }}</span>
          <span v-else-if="saveErr" class="text-[.82em] text-bad" role="alert">{{ saveErr }}</span>
          <span v-else class="text-[.8em] text-text2">Nothing is deleted on its own. After this time, trash is only offered for deletion.</span>
        </div>
      </form>
    </section>
  </div>
</template>

<style scoped>
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}
.dot.free {
  border: 1.5px solid var(--text3);
}
</style>
