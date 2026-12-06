<script setup lang="ts">
/**
 * Sync activity: what this device sent to Aureon and what came back, kept across reloads.
 * Open from Connections → Sync activity, Settings, or /?view=sync-log.
 * Built from the shared pieces: GlassDialog, SegPills (liquid indicator), stat tiles, list rows.
 */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspaceSync } from '@/stores/workspaceSync'
import { deviceLabel, useSyncLog, type SyncEntry, type SyncKind } from '@/stores/syncLog'

const ui = useUi()
const sync = useWorkspaceSync()
const log = useSyncLog()

type Filter = 'all' | 'deletes' | 'back' | 'errors'
const filter = ref<Filter>(log.cameBack ? 'back' : 'all')
const FILTERS: { k: Filter; l: string }[] = [
  { k: 'all', l: 'All' },
  { k: 'deletes', l: 'Deletes' },
  { k: 'back', l: 'Came back' },
  { k: 'errors', l: 'Errors' },
]
const isError = (e: SyncEntry) => e.kind === 'error' || (e.status !== undefined && (e.status === 0 || e.status >= 400))
const rows = computed(() => {
  const f = filter.value
  return log.entries
    .filter((e) =>
      f === 'all' ? true : f === 'deletes' ? e.kind === 'delete' || e.kind === 'resume' || e.kind === 'gone-in' : f === 'back' ? e.kind === 'back' || e.kind === 'stale' : isError(e),
    )
    .slice()
    .reverse()
    .slice(0, 200)
})

const KIND: Record<SyncKind, { i: string; l: string; c: string }> = {
  load: { i: 'cloud_download', l: 'Loaded from Aureon', c: 'var(--accent)' },
  put: { i: 'cloud_upload', l: 'Saved', c: 'var(--ok)' },
  delete: { i: 'delete', l: 'Deleted', c: 'var(--bad)' },
  in: { i: 'south_west', l: 'From another device', c: 'var(--accent)' },
  'gone-in': { i: 'remove_circle', l: 'Deleted elsewhere', c: 'var(--text2)' },
  stale: { i: 'block', l: 'Old copy ignored', c: 'var(--text2)' },
  back: { i: 'history', l: 'Came back after delete', c: 'var(--warn)' },
  resume: { i: 'replay', l: 'Delete finished after reload', c: 'var(--ok)' },
  import: { i: 'move_to_inbox', l: 'dev01 import', c: 'var(--accent)' },
  error: { i: 'error', l: 'Error', c: 'var(--bad)' },
}
const time = (ms: number) => {
  const d = new Date(ms)
  const today = new Date().toDateString() === d.toDateString()
  return (today ? '' : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
const pill = (e: SyncEntry) => (e.status === undefined ? null : e.status === 0 ? { t: 'offline', c: 'var(--bad)' } : { t: String(e.status), c: e.status < 300 ? 'var(--ok)' : 'var(--bad)' })

const stats = computed(() => [
  { k: 'st', l: 'Sync', v: sync.state === 'ready' ? (sync.pending ? 'Saving' : 'Up to date') : sync.state === 'loading' ? 'Loading' : sync.state === 'error' ? 'Error' : sync.state === 'unsupported' ? 'Not available' : 'Not loaded', c: sync.state === 'ready' && !sync.pending ? 'var(--ok)' : sync.state === 'error' ? 'var(--bad)' : 'var(--text)' },
  { k: 'p', l: 'Waiting to save', v: String(sync.pending), c: sync.pending ? 'var(--warn)' : 'var(--text)' },
  { k: 'b', l: 'Came back', v: String(log.cameBack), c: log.cameBack ? 'var(--warn)' : 'var(--text)' },
  { k: 'e', l: 'Errors', v: String(log.errors), c: log.errors ? 'var(--bad)' : 'var(--text)' },
])

async function copy() {
  const text = log.report()
  try {
    await navigator.clipboard.writeText(text)
    ui.toast('Report copied · no cookies or contents included', 'content_copy')
  } catch {
    ui.toast('Couldn’t copy on this device', 'error')
  }
}
function clear() {
  const before = log.entries.slice()
  log.clear()
  ui.toast('Activity cleared', 'delete_sweep', () => (log.entries = before))
}
const device = deviceLabel()
const build = typeof __BUILD__ !== 'undefined' ? __BUILD__.id : 'dev'
</script>

<template>
  <GlassDialog name="syncLog" label="Sync activity" icon="manage_history" :subtitle="`${device} · build ${build}`" size="L" tall body-class="flex flex-col gap-3 px-4 pb-4 pt-3">
    <template #actions>
      <button aria-label="Copy report" data-tip="Copy report" class="sl-icon" @click="copy"><span class="ms text-[19px]">content_copy</span></button>
      <button aria-label="Clear activity" data-tip="Clear" class="sl-icon" @click="clear"><span class="ms text-[19px]">delete_sweep</span></button>
    </template>

    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div v-for="s in stats" :key="s.k" class="sl-stat">
        <span class="text-[.76em] font-[550] text-text3">{{ s.l }}</span>
        <span class="truncate text-[1.15em] font-[600] tabular-nums" :style="{ color: s.c }">{{ s.v }}</span>
      </div>
    </div>

    <SegPills v-model="filter" :options="FILTERS" label="Show" track-class="self-start" />

    <div v-if="!rows.length" class="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
      <span class="ms text-[40px] text-text3">{{ filter === 'back' ? 'verified' : 'inbox' }}</span>
      <div class="font-[650]">{{ filter === 'back' ? 'Nothing has come back' : filter === 'errors' ? 'No errors' : 'No activity yet' }}</div>
      <div class="max-w-[320px] text-[.86em] text-text2">Saves, deletes and changes from other devices show up here, and stay after a reload.</div>
    </div>

    <ol v-else class="sl-list">
      <li v-for="(e, i) in rows" :key="e.at + ':' + i" class="sl-row">
        <span class="sl-badge" :style="{ color: KIND[e.kind].c, background: `color-mix(in srgb, ${KIND[e.kind].c} 14%, transparent)` }">
          <span class="ms text-[18px]">{{ KIND[e.kind].i }}</span>
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <div class="flex min-w-0 items-baseline gap-2">
            <span class="truncate font-[600]">{{ e.title || KIND[e.kind].l }}</span>
            <span v-if="e.title" class="flex-none text-[.76em] text-text3">{{ KIND[e.kind].l }}</span>
          </div>
          <span v-if="e.note" class="text-[.8em] leading-snug text-text2 [overflow-wrap:anywhere]">{{ e.note }}</span>
          <span v-if="e.ns" class="truncate font-mono text-[.72em] text-text3">{{ e.ns }}/{{ e.id }}</span>
        </div>
        <div class="flex flex-none flex-col items-end gap-1">
          <span class="text-[.74em] tabular-nums text-text3">{{ time(e.at) }}</span>
          <span v-if="pill(e)" class="sl-pill" :style="{ color: pill(e)!.c, borderColor: `color-mix(in srgb, ${pill(e)!.c} 40%, transparent)` }">{{ pill(e)!.t }}</span>
        </div>
      </li>
    </ol>
  </GlassDialog>
</template>

<style scoped>
.sl-icon {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--fill);
  color: var(--text2);
  cursor: pointer;
}
.sl-icon:hover {
  background: var(--hover);
  color: var(--text);
}
.sl-stat {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--r2);
  background: var(--fill);
}
.sl-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: var(--r2);
  background: var(--fill);
  overflow: hidden;
}
.sl-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--sep);
}
.sl-row:last-child {
  border-bottom: 0;
}
.sl-badge {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
}
.sl-pill {
  padding: 1px 7px;
  border: 1px solid;
  border-radius: 9999px;
  font-size: 0.7em;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
</style>
