<script setup lang="ts">
/** Paste a .env file; values are masked as soon as they're parsed and sent to Aureon settings. */
import { computed, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { KEY_CATEGORIES } from '@/data/seed'
import { uid } from '@/lib/util'
import { useIntegrations } from './store'
import type { EnvKey } from '@/types'

const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const txt = ref('')
const env = ref<EnvKey['env']>('development')
const proj = 'aureon-server'
const envOpts: { k: EnvKey['env']; l: string }[] = [
  { k: 'development', l: 'Dev' },
  { k: 'staging', l: 'Staging' },
  { k: 'production', l: 'Prod' },
]

const gc = (k: string) =>
  /^(ANTHROPIC|OPENAI|GEMINI|OLLAMA|AI_)/.test(k) ? 'ai' : /^GITHUB/.test(k) ? 'github' : /^DHAN/.test(k) ? 'dhan' : /^DISCORD/.test(k) ? 'discord' : /^MT5/.test(k) ? 'mt5' : /^AGENT/.test(k) ? 'agents' : 'payments'
/** Parsed lines. Raw values stay in this component only until Import sends them. */
const parsed = computed(() =>
  txt.value
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=')
      const key = l.slice(0, i).trim().replace(/^export\s+/, '')
      const val = l.slice(i + 1).trim().replace(/^["']|["']$/g, '')
      const sec = /KEY|TOKEN|SECRET|PASSWORD|WEBHOOK/.test(key)
      return { key, val, mask: sec ? '••••' + val.slice(-4) : val, sec, cat: gc(key) }
    })
    .filter((x) => /^[A-Z][A-Z0-9_]*$/.test(x.key)),
)

async function go() {
  const list = parsed.value
  if (!list.length) return
  if (st.live) {
    // one at a time, reporting exactly what Aureon accepted
    let saved = 0
    const failed: string[] = []
    for (const x of list) {
      const err = await st.saveSettingLive(x.key, x.val)
      if (err) failed.push(x.key)
      else saved++
    }
    txt.value = ''
    ui.close('kImp')
    if (saved) ws.addLog('key_change', saved + ' keys imported to Aureon', { k: 'keys', id: '' }, 'values not recorded')
    ui.toast(failed.length ? `${saved} saved · ${failed.length} refused (${failed.slice(0, 3).join(', ')})` : saved + ' keys saved on Aureon', failed.length ? 'error' : 'upload')
    return
  }
  const add: EnvKey[] = list.map((x) => ({
    id: uid('k'), key: x.key, cat: x.cat, env: env.value, proj, kind: x.sec ? 'secret' : 'text', mask: x.mask, src: 'db', upd: 'Just now', test: null, rot: x.sec, exp: '', desc: 'Imported',
  }))
  list.forEach((x) => st.pushSetting(x.key, x.val))
  ws.keys = [...ws.keys, ...add]
  txt.value = ''
  ui.close('kImp')
  ws.addLog('key_change', add.length + ' keys imported', { k: 'keys', id: '' }, env.value + ' · values not recorded')
  ui.toast(add.length + ' keys imported', 'upload')
}
</script>

<template>
  <MiniDialog name="kImp" label="Import .env" :width="520">
    <span class="text-[1.05em] font-[680]">Import environment configuration</span>
    <span class="text-[.82em] text-text2">Paste a .env file. Values are masked as soon as they’re read and go straight to the server.</span>
    <textarea
      v-model="txt"
      aria-label=".env contents"
      spellcheck="false"
      :placeholder="'OPENAI_API_KEY=…\nGITHUB_TOKEN=…'"
      rows="5"
      class="resize-none rounded-r3 border border-sep bg-fill px-3 py-2.5 font-mono text-[.82em] [-webkit-text-security:disc]"
    />
    <div class="flex items-center gap-2.5">
      <SegPills v-model="env" :options="envOpts" label="Environment" track-class="flex-none max-w-full overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-[11px] text-[.8em]" />
      <span class="text-[.8em] text-text2">{{ parsed.length }} keys found</span>
    </div>
    <div class="flex max-h-[180px] flex-col gap-1 overflow-y-auto [scrollbar-width:none]">
      <div v-for="(x, i) in parsed" :key="i" class="flex items-center gap-2.5 px-0.5 py-1 text-[.8em]">
        <span class="flex-1 break-all font-mono">{{ x.key }}</span>
        <span class="text-text3">{{ KEY_CATEGORIES[x.cat]?.[0] ?? x.cat }}</span>
        <span class="font-mono text-text2">{{ x.mask }}</span>
      </div>
    </div>
    <div class="flex justify-end gap-2">
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="ui.close('kImp')">Cancel</button>
      <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" :style="{ opacity: parsed.length ? 1 : 0.4 }" @click="go">Import</button>
    </div>
  </MiniDialog>
</template>
