<script setup lang="ts">
/** Add a key, or edit one after re-auth. The value goes to Aureon settings and is only kept here as a mask. */
import { computed, reactive, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { KEY_CATEGORIES } from '@/data/seed'
import { uid } from '@/lib/util'
import { useIntegrations } from './store'
import type { EnvKey } from '@/types'

const props = defineProps<{ id?: string | null }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()

const x0 = props.id ? ws.keys.find((k) => k.id === props.id) : undefined
const f = reactive({
  key: x0?.key ?? '',
  cat: x0?.cat ?? 'ai',
  env: (x0?.env ?? 'development') as EnvKey['env'],
  proj: x0?.proj ?? 'aureon-server',
  kind: x0?.kind ?? 'secret',
  val: '',
  desc: x0?.desc ?? '',
  err: '',
})
const head = x0 ? 'Edit ' + x0.key : 'Add a key'
const cats = Object.keys(KEY_CATEGORIES).map((c) => ({ v: c, l: KEY_CATEGORIES[c][0] }))
const kinds = [
  { k: 'secret', l: 'Secret' },
  { k: 'text', l: 'Text' },
  { k: 'url', l: 'URL' },
  { k: 'bool', l: 'Boolean' },
]
const prod = computed(() => f.env === 'production')

const busy = ref(false)
async function save() {
  if (!/^[A-Z][A-Z0-9_]*$/.test(f.key)) {
    f.err = 'Use UPPER_SNAKE_CASE for the key name'
    return
  }
  if (st.live) {
    // Aureon decides: only report success once the server accepted the value
    if (!f.val) {
      f.err = 'Enter a value to save on the server'
      return
    }
    busy.value = true
    const err = await st.saveSettingLive(f.key, f.val)
    busy.value = false
    if (err) {
      f.err = err
      return
    }
    f.val = ''
    ui.close('kEdit')
    ws.addLog('key_change', f.key + (x0 ? ' updated' : ' added'), { k: 'keys', id: f.key }, 'Saved on Aureon · value not recorded')
    ui.toast(f.key + ' saved on Aureon', 'key')
    return
  }
  const mask = f.kind === 'secret' ? (f.val ? '••••' + f.val.slice(-4) : '') : f.val
  if (x0) {
    ws.updKey(x0.id, { desc: f.desc, mask: f.val ? mask : x0.mask, src: f.val ? 'db' : x0.src, upd: 'Just now', test: f.val ? null : x0.test })
  } else {
    ws.keys = [
      ...ws.keys,
      { id: uid('k'), key: f.key, cat: f.cat, env: f.env, proj: f.proj, kind: f.kind, mask, src: f.val ? 'db' : 'unset', upd: 'Just now', test: null, rot: f.kind === 'secret', exp: '', desc: f.desc },
    ]
  }
  if (f.val) st.pushSetting(f.key, f.val)
  f.val = ''
  ui.close('kEdit')
  ws.addLog('key_change', f.key + (x0 ? ' updated' : ' added'), { k: 'keys', id: x0?.id ?? '' }, f.env + ' · value not recorded')
  ui.toast(f.key + ' saved · value sent to the server', 'key')
}
const clr = () => (f.err = '')
</script>

<template>
  <MiniDialog name="kEdit" :label="head" :width="460">
    <span class="text-[1.05em] font-[680]">{{ head }}</span>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Key name</span>
      <input v-model="f.key" type="text" aria-label="Key name" placeholder="PROVIDER_API_KEY" autocomplete="off" class="finp w-full font-mono" @input="clr" />
    </label>
    <div class="grid grid-cols-2 gap-2.5">
      <label class="flex flex-col gap-[5px]">
        <span class="flbl">Provider</span>
        <select v-model="f.cat" class="fsel" @change="clr">
          <option v-for="c in cats" :key="c.v" :value="c.v">{{ c.l }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-[5px]">
        <span class="flbl">Environment</span>
        <select v-model="f.env" class="fsel" @change="clr">
          <option value="development">Development</option>
          <option value="staging">Staging</option>
          <option value="production">Production</option>
        </select>
      </label>
    </div>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Project</span>
      <input v-model="f.proj" type="text" aria-label="Project" autocomplete="off" class="finp w-full" @input="clr" />
    </label>
    <div class="flex flex-col gap-[5px]">
      <span class="flbl">Type</span>
      <SegPills v-model="f.kind" :options="kinds" label="Type" track-class="flex-none max-w-full overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-[11px] text-[.8em]" />
    </div>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Value</span>
      <input
        v-model="f.val"
        :type="f.kind === 'secret' ? 'password' : 'text'"
        aria-label="Value"
        :placeholder="x0 ? 'Leave empty to keep the current value' : 'Value'"
        autocomplete="off"
        spellcheck="false"
        class="finp font-mono"
        @input="clr"
      />
    </label>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Description</span>
      <input v-model="f.desc" type="text" aria-label="Description" autocomplete="off" class="finp w-full" @input="clr" />
    </label>
    <div v-if="prod" class="flex gap-2 rounded-r3 px-2.5 py-2 text-[.8em]" style="background: color-mix(in oklch, var(--bad) 12%, transparent)">
      <span class="ms text-[17px] text-bad">warning</span>Production · services using this key pick up the change on their next restart.
    </div>
    <span v-if="f.err" class="text-[.82em] text-bad">{{ f.err }}</span>
    <div class="flex justify-end gap-2">
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="ui.close('kEdit')">Cancel</button>
      <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="save">Save</button>
    </div>
  </MiniDialog>
</template>

<style scoped>
.flbl {
  font-size: 0.76em;
  color: var(--text2);
  font-weight: 550;
}
.finp {
  height: 40px;
  padding: 0 12px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
.fsel {
  height: 40px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
</style>
