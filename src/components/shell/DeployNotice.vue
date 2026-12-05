<script setup lang="ts">
/**
 * Floating build & deploy notice (top-right, clear glass, inside the safe area).
 *
 * One instance for the whole app. Collapsed it is a small pill (stage + real percentage, or
 * an indeterminate shimmer when the server gives no stage counts); expanded it shows the
 * details the server reported. "Deployed" appears only for outcome `completed`, which Aureon
 * records after health verification. When a newer frontend is live, it offers the update.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useDeploys } from '@/stores/deploys'
import { useVersion } from '@/stores/version'
import type { Tone } from '@/services/deploys'

const dep = useDeploys()
const ver = useVersion()
const confirmUpdate = ref(false)

const n = computed(() => (dep.visible ? dep.notice : null))
const showUpdate = computed(() => !!ver.available)
const shown = computed(() => !!n.value || showUpdate.value)
const expanded = computed(() => !dep.collapsed)

const TONE: Record<Tone, string> = { info: 'var(--accent)', ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)', muted: 'var(--text3)' }
const ICON: Record<Tone, string> = { info: 'deployed_code', ok: 'check_circle', warn: 'warning', bad: 'error', muted: 'help' }
const tone = computed(() => (n.value ? TONE[n.value.tone] : 'var(--accent)'))
const icon = computed(() => (n.value ? (n.value.kind === 'ci' && !n.value.done ? 'construction' : ICON[n.value.tone]) : 'system_update'))

// elapsed time ticks only while expanded and running
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
watch(
  () => !!n.value && !n.value.done && expanded.value,
  (on) => {
    clearInterval(tick)
    if (on) tick = setInterval(() => (now.value = Date.now()), 1000)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearInterval(tick))
const elapsed = computed(() => {
  const s = n.value?.startedAt
  if (!s) return ''
  const end = n.value?.finishedAt ? Date.parse(n.value.finishedAt) : now.value
  const sec = Math.max(0, Math.round((end - Date.parse(s)) / 1000))
  return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`
})
const startTime = computed(() => (n.value?.startedAt ? new Date(n.value.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''))
const status = computed(() => {
  const x = n.value
  if (!x) return ''
  if (!x.done) return x.stale ? 'Running · host quiet' : 'Running'
  return x.success ? 'Succeeded' : x.tone === 'bad' ? 'Failed' : x.tone === 'warn' ? 'Finished · unverified' : 'Finished'
})

function update() {
  if (ver.openWindows() && !confirmUpdate.value) {
    confirmUpdate.value = true
    return
  }
  void ver.update()
}
</script>

<template>
  <Transition name="dn">
    <section
      v-if="shown"
      class="deploy-notice glass-strong"
      :class="{ open: expanded }"
      role="status"
      aria-live="polite"
      :aria-label="n ? `${n.title}: ${n.stage}` : 'A new version of Astra is available'"
      :style="{ '--tone': tone }"
    >
      <button class="dn-head" :aria-expanded="expanded" @click="dep.setCollapsed(expanded)">
        <span class="ms dn-icon" :class="{ spin: n && !n.done }">{{ icon }}</span>
        <span class="dn-title">
          <span class="dn-stage">{{ n ? n.stage : 'New version available' }}</span>
          <span v-if="n && expanded" class="dn-sub">{{ n.title }}{{ n.repo ? ' · ' + n.repo : '' }}</span>
        </span>
        <span v-if="n && n.pct != null && !n.done" class="dn-pct">{{ n.pct }}%</span>
        <span class="ms dn-chev">{{ expanded ? 'expand_less' : 'expand_more' }}</span>
      </button>

      <div v-if="n && !n.done" class="dn-bar" :class="{ ind: n.pct == null }" role="progressbar" :aria-valuenow="n.pct ?? undefined" aria-valuemin="0" aria-valuemax="100">
        <span :style="n.pct != null ? { transform: `scaleX(${n.pct / 100})` } : undefined" />
      </div>

      <div v-if="expanded" class="dn-body">
        <dl v-if="n">
          <template v-if="n.environment"><dt>Environment</dt><dd>{{ n.environment }}</dd></template>
          <template v-if="n.branch"><dt>Branch</dt><dd>{{ n.branch }}</dd></template>
          <dt>Stage</dt><dd>{{ n.stage }}</dd>
          <template v-if="n.sha"><dt>Commit</dt><dd class="mono">{{ n.sha.slice(0, 7) }}<template v-if="n.pr"> · PR #{{ n.pr }}</template></dd></template>
          <template v-if="n.message"><dt>Message</dt><dd class="clip">{{ n.message }}</dd></template>
          <template v-if="startTime"><dt>Started</dt><dd>{{ startTime }}</dd></template>
          <template v-if="elapsed"><dt>Elapsed</dt><dd>{{ elapsed }}</dd></template>
          <dt>Status</dt><dd :style="{ color: tone }">{{ status }}</dd>
          <template v-if="n.error"><dt>Reason</dt><dd class="err wrap">{{ n.error }}</dd></template>
          <dt>Version</dt><dd class="mono">{{ ver.current.id }}</dd>
        </dl>
        <p v-if="showUpdate" class="dn-update">
          A newer Astra ({{ ver.available!.sha ? ver.available!.sha.slice(0, 7) : ver.available!.id }}) is live.
          <template v-if="confirmUpdate">Open windows will close; your saved workspace stays.</template>
        </p>
        <p v-if="ver.error" class="dn-update err">{{ ver.error }}</p>
        <div class="dn-actions">
          <button v-if="n && n.logs && n.runId != null" class="dn-btn" @click="dep.openLogs()">
            <span class="ms">terminal</span>View logs
          </button>
          <a v-else-if="n && n.url" class="dn-btn" :href="n.url" target="_blank" rel="noopener noreferrer"><span class="ms">open_in_new</span>Details</a>
          <span class="flex-1" />
          <button v-if="n" class="dn-btn" @click="dep.dismiss()">Dismiss</button>
          <button v-if="showUpdate" class="dn-btn primary" :disabled="ver.updating" @click="update">
            <span class="ms">refresh</span>{{ ver.updating ? 'Saving…' : confirmUpdate ? 'Update anyway' : 'Update' }}
          </button>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.deploy-notice {
  position: fixed;
  z-index: 900;
  top: calc(env(safe-area-inset-top) + 10px);
  right: calc(env(safe-area-inset-right) + 12px);
  width: min(340px, calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)));
  border-radius: 20px;
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  transform-origin: top right;
  transition: width 0.35s var(--ease-spring, ease);
}
.deploy-notice:not(.open) {
  width: auto;
  max-width: min(340px, calc(100vw - 24px));
  border-radius: 9999px;
}
.dn-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 6px 10px 6px 12px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.dn-icon {
  font-size: 20px;
  color: var(--tone);
}
.dn-icon.spin {
  animation: bBreath 1.6s ease-in-out infinite;
}
.dn-title {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}
.dn-stage {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 650;
}
.dn-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.86em;
  color: var(--text2);
}
.dn-pct {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: var(--tone);
}
.dn-chev {
  font-size: 18px;
  color: var(--text3);
}
.dn-bar {
  height: 3px;
  margin: 0 12px 6px;
  border-radius: 3px;
  background: var(--fill);
  overflow: hidden;
}
.dn-bar > span {
  display: block;
  height: 100%;
  background: var(--tone);
  transform-origin: left;
  transition: transform 0.6s var(--ease-soft, ease);
}
.dn-bar.ind > span {
  width: 35%;
  animation: dn-ind 1.3s ease-in-out infinite;
}
@keyframes dn-ind {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(300%);
  }
}
.dn-body {
  padding: 2px 12px 10px;
  border-top: 1px solid var(--sep);
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 3px 12px;
  margin: 8px 0 4px;
}
dt {
  color: var(--text3);
}
dd {
  margin: 0;
  min-width: 0;
}
.mono {
  font-family: var(--mono, ui-monospace, monospace);
  font-size: 0.92em;
}
.clip {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.err {
  color: var(--bad);
}
.wrap {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.dn-update {
  margin: 6px 0 2px;
  color: var(--text2);
  line-height: 1.4;
}
.dn-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.dn-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 9999px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}
.dn-btn .ms {
  font-size: 16px;
}
.dn-btn.primary {
  background: var(--accent);
  color: var(--on-accent, #fff);
}
.dn-btn:disabled {
  opacity: 0.6;
}
.dn-enter-active {
  transition:
    opacity 0.25s,
    transform 0.5s var(--ease-spring, ease);
}
.dn-leave-active {
  transition:
    opacity 0.2s,
    transform 0.2s ease-in;
}
.dn-enter-from,
.dn-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.94);
}
@media (prefers-reduced-motion: reduce) {
  .dn-icon.spin,
  .dn-bar.ind > span {
    animation: none;
  }
  .dn-bar.ind > span {
    width: 100%;
    opacity: 0.5;
  }
}
</style>
