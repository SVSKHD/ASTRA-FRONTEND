<script setup lang="ts">
/**
 * Chat tab: the workspace foundation. Wide screens get the two regions chat will use (a
 * conversation rail and the conversation area); phones get the conversation area alone.
 * It shows an honest empty state and has no composer, model selector or messaging yet.
 * Bubbles' voice conversation is a separate service and is not touched here.
 */
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'

const ui = useUi()
</script>

<template>
  <div class="flex h-full min-h-0" data-chat-workspace>
    <aside v-if="!ui.mobile" class="chat-rail" aria-label="Conversations">
      <div class="px-4 pb-2 pt-3.5 text-[.78em] font-[650] text-text3">Conversations</div>
      <ScrollArea content-class="flex flex-col px-3 pb-4">
        <p class="m-0 px-1 py-6 text-center text-[.84em] leading-normal text-text3">No conversations yet</p>
      </ScrollArea>
    </aside>
    <section class="flex min-w-0 flex-1 flex-col" aria-label="Conversation">
      <ScrollArea content-class="flex min-h-full flex-col items-center justify-center px-6 py-12 text-center">
        <span class="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent" aria-hidden="true">
          <span class="ms text-[30px]">forum</span>
        </span>
        <h2 class="m-0 mt-3 text-[1.05em] font-[650]">Chat</h2>
        <p class="m-0 mt-1.5 max-w-[340px] text-[.88em] leading-normal text-text2">Your conversations will appear here.</p>
      </ScrollArea>
    </section>
  </div>
</template>

<style scoped>
.chat-rail {
  display: flex;
  width: 260px;
  flex: none;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--sep);
}
</style>
