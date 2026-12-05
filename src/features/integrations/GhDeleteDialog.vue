<script setup lang="ts">
/** Type-the-name confirmation before deleting a repository. */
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

const repo = computed(() => ws.repos.find((r) => r.id === props.id))
const ok = computed(() => !!repo.value && v.value === repo.value.name)
function del() {
  if (st.live) {
    st.unsupported('Deleting repositories')
    useUi().close('ghDel')
    return
  }
  const r = repo.value
  if (!r || !ok.value) return
  ws.repos = ws.repos.filter((y) => y.id !== r.id)
  st.setGh({ sel: ws.repos[0]?.id, detail: false })
  ui.close('ghDel')
  ui.toast(r.name + ' deleted', 'delete')
}
</script>

<template>
  <MiniDialog name="ghDel" label="Delete repository" role="alertdialog" :scroll="false">
    <template v-if="repo">
      <span class="grid h-11 w-11 place-items-center rounded-[13px] text-bad" style="background: color-mix(in oklch, var(--bad) 15%, transparent)">
        <span class="ms text-[24px]">delete_forever</span>
      </span>
      <span class="text-[1.05em] font-[680]">Delete {{ repo.name }}?</span>
      <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">This permanently deletes the repository, its wiki, issues, comments, packages, secrets and workflow runs. It can’t be undone.</span>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Type <b class="font-mono text-text">{{ repo.name }}</b> to confirm</span>
        <input
          ref="inp"
          v-model="v"
          aria-label="Repository name"
          autocomplete="off"
          spellcheck="false"
          class="h-10 rounded-r3 border border-sep bg-fill px-3 font-mono"
          @keydown.enter="del"
        />
      </label>
      <div class="flex justify-end gap-2">
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-fill px-4 font-[550]" @click="ui.close('ghDel')">Cancel</button>
        <button class="h-10 cursor-pointer rounded-[20px] border-0 bg-bad px-[18px] font-[650] text-white" :disabled="!ok" :style="{ opacity: ok ? 1 : 0.4 }" @click="del">
          Delete repository
        </button>
      </div>
    </template>
  </MiniDialog>
</template>
