<script setup lang="ts">
/** Delete a key (after re-auth). Production keys need the name typed. */
import { computed, onMounted, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useIntegrations } from './store'

const props = defineProps<{ id?: string }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const v = ref('')
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

const key = computed(() => ws.keys.find((y) => y.id === props.id))
const prod = computed(() => key.value?.env === 'production')
const ok = computed(() => !!key.value && (!prod.value || v.value === key.value.key))
async function del() {
  const k = key.value
  if (!k || !ok.value) return
  if (st.live) {
    const err = await st.saveSettingLive(k.key, null)
    if (err) {
      ui.toast(err, 'error')
      return
    }
    ui.close('kDel')
    ws.addLog('key_change', k.key + ' removed from Aureon', { k: 'keys', id: k.id }, k.cat)
    ui.toast(k.key + ' removed · the server falls back to .env or the default', 'delete')
    return
  }
  ws.keys = ws.keys.filter((y) => y.id !== k.id)
  st.pushSetting(k.key, null)
  ui.close('kDel')
  ws.addLog('key_change', k.key + ' deleted', { k: 'keys', id: k.id }, k.env)
  ui.toast(k.key + ' deleted', 'delete')
}
</script>

<template>
  <MiniDialog name="kDel" label="Delete key">
    <template v-if="key">
      <span class="grid h-11 w-11 place-items-center rounded-[13px] text-bad" style="background: color-mix(in oklch, var(--bad) 15%, transparent)">
        <span class="ms text-[24px]">key_off</span>
      </span>
      <span class="text-[1.05em] font-[680]">Delete {{ key.key }}?</span>
      <span class="text-[.86em] leading-normal text-text2">Anything still reading this key in {{ key.env }} stops working. This can’t be undone.</span>
      <label v-if="prod" class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Type <b class="font-mono text-text">{{ key.key }}</b> to confirm</span>
        <input ref="inp" v-model="v" aria-label="Key name" autocomplete="off" spellcheck="false" class="h-10 rounded-r3 border border-sep bg-fill px-3 font-mono" @keydown.enter="del" />
      </label>
      <div class="flex justify-end gap-2">
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="ui.close('kDel')">Cancel</button>
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-bad px-[18px] font-[650] text-white" :disabled="!ok" :style="{ opacity: ok ? 1 : 0.4 }" @click="del">Delete key</button>
      </div>
    </template>
  </MiniDialog>
</template>
