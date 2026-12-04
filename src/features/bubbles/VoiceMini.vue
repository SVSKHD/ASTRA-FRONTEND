<script setup lang="ts">
/** Minimised voice conversation bar, shown above the command bar (prototype `vc.mini`). */
import { useBubbles } from './store'
import { useVoiceView } from './voiceView'
import VoiceStage from './VoiceStage.vue'

const b = useBubbles()
const { eff, stL, connL, connC, micI, micL, micBg } = useVoiceView()
</script>

<template>
  <div
    v-if="b.voice && b.voice.mode === 'mini'"
    role="region"
    aria-label="Voice conversation with Bubbles"
    class="glass-strong mt-2.5 flex h-[50px] flex-none items-center gap-2.5 rounded-[25px] pl-2.5 pr-1.5"
    style="box-shadow: var(--hl), var(--elev); animation: upIn 0.25s"
  >
    <VoiceStage :st="eff" mini />
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="text-[.86em] font-semibold">Bubbles · {{ stL }}</span>
      <span class="truncate text-[.72em]" :style="{ color: connC }">{{ connL }}</span>
    </div>
    <button
      :aria-label="micL"
      :data-tip="micL"
      class="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-full border-0 text-on-accent"
      :style="{ background: micBg }"
      @click="b.vMic()"
    >
      <span class="ms text-[20px]">{{ micI }}</span>
    </button>
    <button aria-label="Expand" data-tip="Expand" class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2 hover:bg-hover" @click="b.vExpand()">
      <span class="ms text-[20px]">open_in_full</span>
    </button>
    <button aria-label="End conversation" data-tip="End" class="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-full border-0 bg-bad text-white" @click="b.vEnd()">
      <span class="ms text-[20px]">call_end</span>
    </button>
  </div>
</template>
