<script setup lang="ts">
/** Chat toolbar: Chat / Compare, history (phones), new chat. */
import { computed } from 'vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { useUi } from '@/stores/ui'
import { useChat } from './store'
import { chatUi } from './ui'

const ui = useUi()
const chat = useChat()
const mode = computed({ get: () => chat.mode, set: (m: 'single' | 'compare') => chat.setMode(m) })
</script>

<template>
  <button v-if="ui.mobile" class="tb" aria-label="Chats" data-tip="Chats" @click="chatUi.history = true"><span class="ms text-[20px]">menu</span></button>
  <SegPills v-model="mode" :options="[{ k: 'single', l: 'Chat' }, { k: 'compare', l: 'Compare' }]" label="Chat mode" btn-class="px-3.5 text-[.84em]" />
  <div class="flex-1" />
  <button class="tb" aria-label="New chat" data-tip="New chat" :disabled="chat.busy" @click="chat.newChat()"><span class="ms text-[20px]">edit_square</span></button>
</template>

<style scoped>
.tb {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.tb:hover:not(:disabled) {
  background: var(--hover);
}
.tb:disabled {
  opacity: 0.4;
}
</style>
