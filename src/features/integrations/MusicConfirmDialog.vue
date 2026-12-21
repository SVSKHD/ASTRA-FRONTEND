<script setup lang="ts">
/** Confirm revoking or regenerating a Music API key. */
import { computed, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useMusicKeys } from './musicStore'

const props = defineProps<{ id?: string; action?: 'revoke' | 'regenerate' }>()
const ui = useUi()
const st = useMusicKeys()
const key = computed(() => st.keys?.find((k) => k.id === props.id))
const revoke = computed(() => props.action === 'revoke')
const msg = ref('')

async function go() {
  if (!props.id || !props.action) return
  msg.value = (await st.act(props.id, props.action)) ?? ''
}
</script>

<template>
  <MiniDialog name="mConfirm" :label="revoke ? 'Revoke key' : 'Regenerate key'" role="alertdialog">
    <template v-if="key">
      <span class="grid h-11 w-11 place-items-center rounded-[13px]" :class="revoke ? 'text-bad' : 'text-accent'" :style="{ background: revoke ? 'color-mix(in oklch, var(--bad) 15%, transparent)' : 'var(--accent-soft)' }">
        <span class="ms text-[24px]">{{ revoke ? 'key_off' : 'autorenew' }}</span>
      </span>
      <span class="text-[1.05em] font-[680]">{{ revoke ? 'Revoke' : 'Regenerate' }} {{ key.name }}?</span>
      <span class="text-[.86em] leading-normal text-text2">
        <span class="font-mono text-text">{{ key.prefix }}…</span>
        <template v-if="revoke"> stops working at once. An app still using it gets 401 until it has a new key.</template>
        <template v-else> is replaced by a new key with the same name and scopes, valid as long as this one was issued for. This key stops working at once, so update the app’s secret straight away.</template>
      </span>
      <span v-if="msg" class="text-[.82em] text-bad" role="alert">{{ msg }}</span>
      <div class="flex justify-end gap-2">
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" :disabled="!!st.busy" @click="ui.close('mConfirm')">Cancel</button>
        <button
          class="h-10 cursor-pointer rounded-[20px] border-0 px-[18px] font-[650]"
          :class="revoke ? 'bg-bad text-white' : 'bg-accent text-on-accent'"
          :disabled="!!st.busy"
          data-testid="music-confirm-yes"
          @click="go"
        >
          {{ st.busy ? (revoke ? 'Revoking…' : 'Regenerating…') : revoke ? 'Revoke key' : 'Regenerate' }}
        </button>
      </div>
    </template>
    <span v-else class="text-text3">That key is no longer listed.</span>
  </MiniDialog>
</template>
