<script setup lang="ts">
/**
 * Music API keys: the apps that use Aureon Music and their keys. Lists show a key's prefix
 * only; the plaintext appears once, in MusicRevealDialog, when a key is issued or regenerated.
 */
import { onMounted } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useMockAdapters } from '@/api/client'
import { useMusicKeys } from './musicStore'
import { keyState, scopeSummary, shortDate } from './musicKeys'

const ui = useUi()
const st = useMusicKeys()
const mock = useMockAdapters()
onMounted(() => void st.load())

const ago = (iso: string | null | undefined) => {
  if (!iso) return 'Never used'
  const m = Math.round((Date.now() - Date.parse(iso)) / 6e4)
  return 'Used ' + (m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)} days ago`)
}
const viewOpts: { k: 'active' | 'all'; l: string }[] = [
  { k: 'active', l: 'Active' },
  { k: 'all', l: 'All' },
]
</script>

<template>
  <GlassDialog name="mKeys" label="Music API keys" size="M" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-4 pr-3 pt-3.5">
        <span class="ms text-[22px] text-accent">library_music</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Music API keys</span>
          <span class="truncate text-[.74em] text-text3">{{ mock ? 'Mock adapter · sample keys, not real ones' : 'Apps that use Aureon Music · a key is shown once' }}</span>
        </div>
        <button aria-label="Add client" data-tip="Add client" class="hbtn" :disabled="st.missing || !st.clients" @click="ui.open('mClient', {})"><span class="ms text-[20px]">add_business</span></button>
        <button aria-label="Issue key" data-tip="Issue key" class="hbtn" :disabled="!st.client?.active" @click="ui.open('mKey', {})"><span class="ms text-[20px]">key</span></button>
        <button aria-label="Close" data-tip="Close" class="hbtn" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 pb-5 pt-3 [scrollbar-width:none]" data-testid="music-keys">
      <div v-if="st.missing" class="p-10 text-center text-text3">This Aureon server has no Music API yet</div>
      <div v-else-if="st.error" class="flex flex-col items-center gap-3 p-10 text-center text-text3">
        <span>{{ st.error }}</span>
        <button class="h-[34px] cursor-pointer rounded-[17px] border-0 bg-fill px-4 font-[550] text-text" @click="st.load()">Retry</button>
      </div>
      <div v-else-if="!st.clients" class="p-10 text-center text-text3">Loading…</div>
      <div v-else-if="!st.clients.length" class="flex flex-col items-center gap-3 p-10 text-center">
        <span class="text-text2">No apps yet. Add the app that will call the Music API, then issue it a key.</span>
        <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="ui.open('mClient', {})">Add client</button>
      </div>

      <template v-else>
        <div class="mb-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none]" v-roving role="tablist" aria-label="Clients">
          <button
            v-for="c in st.clients"
            :key="c.id"
            role="tab"
            :aria-selected="c.id === st.sel"
            class="flex h-[30px] flex-none cursor-pointer items-center gap-[5px] rounded-[15px] border-0 px-2.5 text-[.8em]"
            :style="{ background: c.id === st.sel ? 'var(--accent-soft)' : 'var(--fill)', color: c.id === st.sel ? 'var(--accent)' : 'var(--text)' }"
            @click="st.pick(c.id)"
          >
            <span class="ms text-[15px]">apps</span>{{ c.name }}<span v-if="!c.active" class="text-text3">· off</span>
          </button>
        </div>

        <div v-if="st.client" class="mb-3 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[.78em] text-text2">
          <span class="font-mono text-text">{{ st.client.slug }}</span>
          <span>{{ scopeSummary(st.client.scopes) }}</span>
          <span v-if="!st.client.active" class="text-warn">Disabled: its keys do not work</span>
          <span class="flex-1" />
          <SegPills :model-value="st.activeOnly ? 'active' : 'all'" :options="viewOpts" label="Keys shown" btn-class="px-3 text-[.92em]" @update:model-value="st.setActiveOnly($event === 'active')" />
        </div>

        <div v-if="st.keysError" class="p-6 text-center text-bad">{{ st.keysError }}</div>
        <div v-else-if="!st.keys" class="p-6 text-center text-text3">Loading keys…</div>
        <div v-else-if="!st.keys.length" class="p-6 text-center text-text3" data-testid="music-no-keys">
          {{ st.activeOnly ? 'No active keys. Issue one to connect the app.' : 'This client has no keys.' }}
        </div>
        <div v-else class="flex flex-col gap-1.5">
          <div v-for="k in st.keys" :key="k.id" class="flex min-w-0 flex-col gap-1.5 rounded-r2 border border-sep bg-glass-strong p-3" :data-key="k.prefix">
            <div class="flex min-w-0 flex-wrap items-center gap-2">
              <span class="min-w-0 break-all text-[.9em] font-semibold">{{ k.name }}</span>
              <span class="font-mono text-[.8em] text-text2">{{ k.prefix }}…</span>
              <span class="rounded-[7px] bg-fill px-[7px] py-0.5 text-[.68em] font-bold" :style="{ color: keyState(k).color }">{{ keyState(k).label }}</span>
              <span class="flex-1" />
              <template v-if="keyState(k).usable">
                <button aria-label="Regenerate" data-tip="Regenerate" class="kbtn" data-testid="music-regenerate" @click="ui.open('mConfirm', { id: k.id, action: 'regenerate' })">
                  <span class="ms text-[19px]">autorenew</span>
                </button>
                <button aria-label="Revoke" data-tip="Revoke" class="kbtn" data-testid="music-revoke" @click="ui.open('mConfirm', { id: k.id, action: 'revoke' })">
                  <span class="ms text-[19px]">key_off</span>
                </button>
              </template>
            </div>
            <div class="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[.74em] text-text3">
              <span>{{ scopeSummary(k.scopes) }}</span>
              <span>{{ k.revoked_at ? 'Revoked ' + shortDate(k.revoked_at) : 'Expires ' + shortDate(k.expires_at) }}</span>
              <span>{{ ago(k.last_used_at) }}</span>
            </div>
          </div>
        </div>
      </template>

      <div class="mt-3 flex items-center gap-2 px-0.5 py-1 text-[.76em] text-text3">
        <span class="ms text-[16px]">shield_lock</span>A key is shown once when it is issued or regenerated, never stored in the browser and never shown in Timeline.
      </div>
    </div>
  </GlassDialog>
</template>

<style scoped>
.hbtn {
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
.hbtn:disabled {
  opacity: 0.4;
  cursor: default;
}
.hbtn:hover:not(:disabled),
.kbtn:hover {
  background: var(--hover);
}
.kbtn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
</style>
