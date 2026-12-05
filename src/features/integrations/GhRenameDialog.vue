<script setup lang="ts">
/** Rename a repository (spaces become dashes). */
import { onMounted, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useIntegrations } from './store'

const props = defineProps<{ id?: string; v?: string }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const v = ref(props.v ?? ws.repos.find((r) => r.id === props.id)?.name ?? '')
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

function save() {
  if (st.live) {
    st.unsupported('Renaming repositories')
    useUi().close('ghRen')
    return
  }
  const n = v.value.trim().replace(/\s+/g, '-')
  if (!n || !props.id) return
  st.repoUpd(props.id, { name: n }, 'Renamed to ' + n)
  ui.close('ghRen')
}
</script>

<template>
  <MiniDialog name="ghRen" label="Rename repository" :width="400" :pad="18" :scroll="false">
    <span class="font-[680]">Rename repository</span>
    <input ref="inp" v-model="v" aria-label="New name" class="h-10 rounded-r3 border border-sep bg-fill px-3 font-mono" @keydown.enter="save" />
    <div class="flex justify-end gap-2">
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550]" @click="ui.close('ghRen')">Cancel</button>
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="save">Rename</button>
    </div>
  </MiniDialog>
</template>
