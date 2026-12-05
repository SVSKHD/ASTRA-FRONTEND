<script setup lang="ts">
/** New / configure / schedule an agent. Aureon has no agent lifecycle API yet, so this edits fixture data (Proposed). */
import { computed, reactive } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { uid } from '@/lib/util'
import { useIntegrations } from './store'
import type { Agent } from '@/types'

const props = defineProps<{ id?: string | null; mode?: 'create' | 'configure' | 'schedule' }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()

const a0 = props.id ? ws.agents.find((a) => a.id === props.id) : undefined
const f = reactive({ name: a0?.name ?? '', cmd: a0?.cmd ?? '', schedule: a0?.schedule ?? '', err: '' })
const mode = props.mode || (props.id ? 'configure' : 'create')
const head = { create: 'New agent', configure: 'Configure agent', schedule: 'Schedule agent' }[mode]
const presets = computed(() =>
  ([['Hourly', '0 * * * *'], ['Daily 2am', '0 2 * * *'], ['Weekdays 9am', '0 9 * * 1-5'], ['Manual', '']] as const).map(([l, v]) => ({ l, v, on: f.schedule === v })),
)

function save() {
  if (st.live) {
    st.unsupported('Creating or configuring agents')
    useUi().close('agF')
    return
  }
  if (!f.name.trim()) {
    f.err = 'Name is required'
    return
  }
  if (props.id) ws.updAgent(props.id, { name: f.name.trim(), cmd: f.cmd, schedule: f.schedule })
  else {
    const a: Agent = {
      id: uid('a'), name: f.name.trim(), icon: 'smart_toy', status: 'idle', desc: 'Created from workspace', progress: 0, startedAt: null,
      last: 'Never', next: f.schedule ? 'Per schedule' : '—', err: null, schedule: f.schedule, cmd: f.cmd,
    }
    ws.agents = [...ws.agents, a]
    st.agSel = a.id
  }
  ui.close('agF')
  ui.toast(props.id ? 'Agent updated' : 'Agent created', 'smart_toy')
}
</script>

<template>
  <MiniDialog name="agF" :label="head" :pad="18" :scroll="false">
    <span class="font-[680]">{{ head }}</span>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Name</span>
      <input v-model="f.name" class="finp" @input="f.err = ''" />
    </label>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Command</span>
      <input v-model="f.cmd" placeholder="python run.py" class="finp" />
    </label>
    <label class="flex flex-col gap-[5px]">
      <span class="flbl">Schedule (cron)</span>
      <input v-model="f.schedule" placeholder="Manual" class="finp" />
    </label>
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="p in presets"
        :key="p.l"
        class="h-7 cursor-pointer rounded-[14px] border-0 px-2.5 text-[.78em] font-[550]"
        :style="{ background: p.on ? 'var(--accent)' : 'var(--fill)', color: p.on ? 'var(--on-accent)' : 'var(--text)' }"
        @click="f.schedule = p.v"
      >
        {{ p.l }}
      </button>
    </div>
    <span v-if="f.err" class="text-[.82em] text-bad">{{ f.err }}</span>
    <div class="flex justify-end gap-2">
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550]" @click="ui.close('agF')">Cancel</button>
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" data-tip="Saved on this device · Aureon has no agent config API yet (Proposed)" @click="save">Save</button>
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
  height: 38px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
  font-family: 'Geist Mono', monospace;
}
</style>
