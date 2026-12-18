<script setup lang="ts">
/**
 * The one time a Music API key is shown. Copy writes it inside the tap (lib/clipboard).
 * Closing, any way, drops it from memory (musicStore.clearReveal).
 */
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useMockAdapters } from '@/api/client'
import { useMusicKeys } from './musicStore'
import { scopeSummary, shortDate } from './musicKeys'

const ui = useUi()
const st = useMusicKeys()
const mock = useMockAdapters()
</script>

<template>
  <MiniDialog name="mReveal" label="Copy the new key" role="alertdialog">
    <template v-if="st.reveal">
      <span class="grid h-11 w-11 place-items-center rounded-[13px] text-warn" style="background: color-mix(in oklch, var(--warn) 18%, transparent)">
        <span class="ms text-[24px]">key</span>
      </span>
      <span class="text-[1.05em] font-[680]">Copy the new key</span>
      <span class="text-[.86em] leading-normal text-text2">
        This is the only time it is shown. Store it in {{ st.client?.name ?? 'the app' }}’s secret store, never in code or chat.
        <template v-if="st.reveal.kind === 'regenerated'"> The old key no longer works.</template>
      </span>
      <code class="block min-w-0 select-all break-all rounded-lg bg-fill px-2.5 py-2 font-mono text-[.84em] text-text" data-testid="music-secret">{{ st.reveal.secret }}</code>
      <span class="text-[.76em] text-text3">
        {{ st.reveal.key.name }} · {{ scopeSummary(st.reveal.key.scopes) }} · expires {{ shortDate(st.reveal.key.expires_at) }}{{ mock ? ' · sample key, not a real one' : '' }}
      </span>
      <span class="min-h-[1.2em] text-[.8em]" :class="st.copied === 'failed' ? 'text-bad' : 'text-ok'" role="status" aria-live="polite">
        {{ st.copied === 'yes' ? 'Copied to the clipboard' : st.copied === 'failed' ? 'The browser blocked the clipboard. Select the key and copy it' : '' }}
      </span>
      <div class="flex justify-end gap-2">
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" data-testid="music-reveal-done" @click="ui.close('mReveal')">
          {{ st.copied === 'yes' ? 'Done' : 'Close without copying' }}
        </button>
        <button class="flex h-10 cursor-pointer items-center gap-1.5 rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" data-testid="music-copy" @click="st.copy()">
          <span class="ms text-[18px]">content_copy</span>Copy key
        </button>
      </div>
    </template>
  </MiniDialog>
</template>
