<script setup lang="ts">
/**
 * Add a key, or edit one after re-auth. The value goes to Aureon settings and is only kept here as a mask.
 * With Aureon, a key is one of the settings Aureon knows (its list is "every editable key"):
 * Add picks one that has no saved value yet, Edit keeps the name fixed, and managed keys are read-only.
 * Keys that need the password ask for it here when the re-auth window has passed.
 */
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { computed, reactive, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { KEY_CATEGORIES } from '@/data/seed'
import { uid } from '@/lib/util'
import { useIntegrations } from './store'
import { useAuth } from '@/stores/auth'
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

/* ---------- Aureon ---------- */
const auth = useAuth()
const CATS = KEY_CATEGORIES
/** keys Aureon knows that have no value saved in Aureon yet (not set, default or .env) */
const choices = computed(() => {
  const SRC: Record<string, string> = { unset: 'not set', default: 'default', env: 'from .env' }
  const groups = new Map<string, { k: string; l: string }[]>()
  for (const k of [...ws.keys].filter((y) => y.src !== 'db' && !y.managed).sort((a, b) => (a.src === 'unset' ? 0 : 1) - (b.src === 'unset' ? 0 : 1) || a.key.localeCompare(b.key))) {
    const g = CATS[k.cat]?.[0] ?? k.cat
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push({ k: k.key, l: `${k.key} · ${SRC[k.src] ?? k.src}` })
  }
  return [...groups].map(([g, items]) => ({ g, items }))
})
const pick = ref(x0?.key ?? '')
/** the Aureon setting being edited or added */
const sel = computed(() => ws.keys.find((k) => k.key === (x0 ? x0.key : pick.value)))
const pw = ref('')
const needPw = computed(() => !!sel.value?.reauth && !st.hasGate())
const isBool = computed(() => sel.value?.kind === 'bool' || sel.value?.kind === 'boolean')
// a switch setting starts at its current value
if (st.live && x0 && (x0.kind === 'bool' || x0.kind === 'boolean')) f.val = x0.mask === 'true' ? 'true' : 'false'
const srcNote = computed(() => {
  const k = sel.value
  if (!k) return ''
  return k.src === 'db'
    ? 'Saved in Aureon. Saving replaces it, without a restart.'
    : k.src === 'env'
      ? 'Comes from the server’s .env. Saving stores a value in Aureon that takes over.'
      : k.src === 'default'
        ? 'Uses Aureon’s default. Saving stores your own value.'
        : 'Not set yet.'
})
async function saveLive() {
  const k = sel.value
  if (!k) return void (f.err = x0 ? 'Aureon no longer lists this key' : 'Choose a key')
  if (k.managed) return
  if (!f.val && !isBool.value) return void (f.err = 'Enter a value to save on the server')
  if (needPw.value && !pw.value) return void (f.err = 'Enter your password · Aureon asks for it before changing this key')
  busy.value = true
  const err = await st.saveSettingLive(k.key, isBool.value ? f.val || 'false' : f.val, pw.value || undefined)
  busy.value = false
  if (err) {
    f.err = err
    if (/password/i.test(err)) pw.value = ''
    return
  }
  f.val = ''
  pw.value = ''
  ui.close('kEdit')
  ws.addLog('key_change', k.key + (x0 ? ' updated' : ' added'), { k: 'keys', id: k.key }, 'Saved on Aureon · value not recorded')
  ui.toast(k.key + ' saved on Aureon', 'key')
}

const busy = ref(false)
async function save() {
  if (st.live) return saveLive()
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

    <!-- Aureon: only the settings it knows -->
    <template v-if="st.live">
      <label v-if="!x0" class="flex flex-col gap-[5px]">
        <span class="flbl">Key</span>
        <MenuSelect v-model="pick" class="font-mono" label="Key" placeholder="Choose a key Aureon knows…" :options="choices.flatMap((c) => c.items.map((o) => ({ value: o.k, label: o.l, group: c.g })))" @update:model-value="clr" />
        <span class="text-[.76em] leading-snug text-text3">
          {{ choices.length ? 'Aureon saves only the keys in its own list. A new key name has to be added on the server first.' : 'Every key Aureon knows already has a value saved. Edit one from the list instead.' }}
        </span>
      </label>
      <div v-if="sel" class="flex flex-col gap-1 rounded-r3 bg-fill px-3 py-2.5">
        <div class="flex min-w-0 items-center gap-2">
          <code class="truncate font-mono text-[.9em] font-[600]">{{ sel.key }}</code>
          <span class="flex-none rounded-full px-2 py-px text-[.7em] font-[600] text-text2" style="background: var(--hover)">{{ CATS[sel.cat]?.[0] ?? sel.cat }}</span>
          <span v-if="sel.reauth" class="ms flex-none text-[16px] text-text3" data-tip="Needs your password">lock</span>
        </div>
        <span v-if="sel.desc" class="text-[.8em] leading-snug text-text2">{{ sel.desc }}</span>
        <span class="text-[.76em] text-text3">{{ srcNote }}<template v-if="sel.mask"> · now {{ sel.mask }}</template></span>
      </div>
      <p v-if="sel?.managed" class="m-0 text-[.84em] leading-normal text-text2">Aureon sets this key itself through its own flow (for example Log in to Dhan), so it can’t be changed here.</p>
      <template v-else-if="sel">
        <div v-if="isBool" class="flex flex-col gap-[5px]">
          <span class="flbl">Value</span>
          <SegPills v-model="f.val" :options="[{ k: 'true', l: 'On' }, { k: 'false', l: 'Off' }]" label="Value" track-class="self-start" />
        </div>
        <label v-else class="flex flex-col gap-[5px]">
          <span class="flbl">{{ x0 ? 'New value' : 'Value' }}</span>
          <input
            v-model="f.val"
            :type="sel.kind === 'secret' ? 'password' : sel.kind === 'url' ? 'url' : 'text'"
            aria-label="Value"
            :inputmode="sel.kind === 'int' ? 'numeric' : sel.kind === 'float' || sel.kind === 'decimal' ? 'decimal' : undefined"
            :placeholder="sel.kind === 'url' ? 'https://…' : sel.kind === 'csv' ? 'Comma-separated' : 'Value'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            class="finp font-mono"
            @input="clr"
          />
        </label>
        <!-- its own sign-in form, so password managers fill only this -->
        <form v-if="needPw" class="flex flex-col gap-[5px]" autocomplete="on" @submit.prevent="save">
          <span class="flbl">Your password</span>
          <input type="email" name="username" autocomplete="username" :value="auth.user?.email" readonly tabindex="-1" aria-hidden="true" class="sr-only" />
          <input v-model="pw" type="password" name="password" aria-label="Your password" autocomplete="current-password" placeholder="Aureon checks it with this change" class="finp" @input="clr" />
          <button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">Submit</button>
        </form>
      </template>
      <span v-if="f.err" role="alert" class="text-[.82em] text-bad">{{ f.err }}</span>
      <div class="flex justify-end gap-2">
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="ui.close('kEdit')">{{ sel?.managed ? 'Close' : 'Cancel' }}</button>
        <button
          v-if="!sel?.managed"
          class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent disabled:opacity-45"
          :disabled="busy || !sel"
          @click="save"
        >
          {{ busy ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </template>

    <template v-else>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Key name</span>
      <input v-model="f.key" type="text" aria-label="Key name" placeholder="PROVIDER_API_KEY" autocomplete="off" class="finp w-full font-mono" @input="clr" />
    </label>
    <div class="grid grid-cols-2 gap-2.5">
      <label class="flex flex-col gap-[5px]">
        <span class="flbl">Provider</span>
        <MenuSelect v-model="f.cat" label="Category" :options="cats.map((c) => ({ value: c.v, label: c.l }))" @update:model-value="clr" />
      </label>
      <label class="flex flex-col gap-[5px]">
        <span class="flbl">Environment</span>
        <MenuSelect
          v-model="f.env"
          label="Environment"
          :options="[
            { value: 'development', label: 'Development' },
            { value: 'staging', label: 'Staging' },
            { value: 'production', label: 'Production' },
          ]"
          @update:model-value="clr"
        />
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
    </template>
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
