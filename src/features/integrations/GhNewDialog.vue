<script setup lang="ts">
/** Create a repository (sample data). */
import { onMounted, reactive, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { uid } from '@/lib/util'
import { useIntegrations } from './store'
import type { Repo } from '@/types'

const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const f = reactive({ name: '', desc: '', vis: 'private' as Repo['vis'], err: '' })
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())
const visOpts: { k: Repo['vis']; l: string }[] = [
  { k: 'private', l: 'Private' },
  { k: 'public', l: 'Public' },
]

function save() {
  if (st.live) {
    st.unsupported('Creating repositories')
    useUi().close('ghNew')
    return
  }
  const n = f.name.trim().replace(/\s+/g, '-')
  if (!n) {
    f.err = 'Repository name is required'
    return
  }
  const r: Repo = { id: uid('g'), name: n, owner: 'dev-sample', vis: f.vis, branch: 'main', mins: 0, upd: 'Just now', status: 'none', perm: 'admin', archived: false, desc: f.desc, lang: '—' }
  ws.repos = [r, ...ws.repos]
  st.setGh({ sel: r.id })
  ui.close('ghNew')
  ws.addLog('gh_push', n + ' · repository created', { k: 'repo', id: r.id })
  ui.toast('Created ' + n, 'commit')
}
</script>

<template>
  <MiniDialog name="ghNew" label="Create repository" :pad="18" :scroll="false">
    <span class="font-[680]">New repository</span>
    <input
      ref="inp"
      v-model="f.name"
      aria-label="Repository name"
      placeholder="repository-name"
      class="h-10 rounded-r3 border border-sep bg-fill px-3 font-mono"
      @keydown.enter="save"
    />
    <input v-model="f.desc" aria-label="Description" placeholder="Description (optional)" class="h-10 rounded-r3 border border-sep bg-fill px-3" @keydown.enter="save" />
    <SegPills v-model="f.vis" :options="visOpts" label="Visibility" track-class="self-start" btn-class="px-3.5 text-[.84em]" />
    <span v-if="f.err" class="text-[.82em] text-bad">{{ f.err }}</span>
    <div class="flex justify-end gap-2">
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550]" @click="ui.close('ghNew')">Cancel</button>
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="save">Create</button>
    </div>
  </MiniDialog>
</template>
