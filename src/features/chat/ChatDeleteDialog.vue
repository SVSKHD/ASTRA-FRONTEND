<script setup lang="ts">
/** Confirm deleting a conversation on Aureon (the app's small confirm card, like deleting a repository). */
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import { useUi } from '@/stores/ui'
import type { ConversationSummary } from '@/services/aiWorkspace'
import { useChat } from './store'

const props = defineProps<{ c: ConversationSummary }>()
const ui = useUi()
const chat = useChat()
function del() {
  ui.close('aiChatDel')
  void chat.remove(props.c)
}
</script>

<template>
  <MiniDialog name="aiChatDel" :label="`Delete ${c.title}?`" role="alertdialog" :scroll="false">
    <span class="grid h-11 w-11 place-items-center rounded-[13px] text-bad" style="background: color-mix(in oklch, var(--bad) 15%, transparent)">
      <span class="ms text-[24px]">delete</span>
    </span>
    <span class="text-[1.05em] font-[680]">Delete “{{ c.title }}”?</span>
    <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">The conversation and its messages are deleted on Aureon. Notes, tasks and artifacts made from it stay.</span>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" @click="ui.close('aiChatDel')">Cancel</button>
      <button class="btn bg-bad text-white" @click="del">Delete</button>
    </div>
  </MiniDialog>
</template>
