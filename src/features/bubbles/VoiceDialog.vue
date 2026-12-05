<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/**
 * Expanded voice conversation with Bubbles: connection chip, stage, transcript,
 * confirmation card for proposed changes, voice settings and the call controls.
 * Closing (X, backdrop, Esc) minimises to the bar above the command bar; End stops it.
 */
import { computed, nextTick, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { BSTATES, STATE_LABEL, useBubbles, type VoiceLang, type VoicePrefs } from './store'
import { useVoiceView } from './voiceView'
import BubblesMascot from './BubblesMascot.vue'
import VoiceStage from './VoiceStage.vue'

defineProps<{ mode?: string; listen?: boolean }>()
const ui = useUi()
const theme = useTheme()
const b = useBubbles()
const v = computed(() => b.voice)
const { eff, stL, connL, connC, micI, micL, micBg } = useVoiceView()

const stageSize = computed(() => Math.max(96, Math.min(ui.mobile ? 140 : 180, Math.round(ui.height * 0.17))))
const LANGS: { k: VoiceLang; l: string }[] = [
  { k: 'en', l: 'English' },
  { k: 'te', l: 'తెలుగు' },
  { k: 'hi', l: 'हिन्दी' },
  { k: 'mx', l: 'Mixed' },
]
const segStyle = (a: boolean) => ({
  background: a ? 'var(--glass-strong)' : 'transparent',
  boxShadow: a ? 'var(--sh-sm), var(--hl)' : 'none',
  color: a ? 'var(--text)' : 'var(--text2)',
})
const bubInt = computed(() => theme.theme.bub ?? 1)
const bubDisp = computed(() => {
  const i = bubInt.value
  return i === 0 ? 'Still' : i < 0.7 ? 'Calm' : i < 1.3 ? 'Normal' : 'Lively'
})
const TOGGLES: { k: keyof VoicePrefs; label: string; sub: string }[] = [
  { k: 'transcribe', label: 'Show live transcription', sub: '' },
  { k: 'saveNotes', label: 'Save conversations as Markdown notes', sub: '' },
  { k: 'wake', label: '“Hey Bubbles” while the app is open', sub: 'Not available in the background in browsers or on iOS' },
  { k: 'privacy', label: 'Don’t keep audio', sub: 'Only text is kept, and only if you save it' },
]

function toggle(k: keyof VoicePrefs) {
  ;(b.vs as unknown as Record<string, boolean>)[k] = !b.vs[k]
}

// keep the newest message in view
const scroller = ref<InstanceType<typeof ScrollArea> | null>(null)
watch(
  () => [v.value?.msgs.length, !!v.value?.proposal, !!v.value?.partial],
  () =>
    nextTick(() => {
      const el = scroller.value?.el
      if (el && !v.value?.set) el.scrollTop = el.scrollHeight
      scroller.value?.check()
    }),
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    b.vSend()
  }
}
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog name="voice" label="Voice conversation with Bubbles" size="M" tall :scroll="false">
    <template #header>
      <div class="flex flex-none items-center gap-2 pb-1.5 pl-4 pr-3 pt-3">
        <span class="inline-flex h-[26px] min-w-0 items-center gap-1.5 overflow-hidden rounded-[13px] bg-fill px-2.5 text-[.74em] text-text2">
          <span class="h-[7px] w-[7px] flex-none rounded-full" :style="{ background: connC }" />
          <span class="truncate">{{ connL }}</span>
        </span>
        <span class="flex-1" />
        <button
          :aria-label="v?.gal ? 'Hide expressions' : 'All expressions'"
          :data-tip="v?.gal ? 'Hide expressions' : 'All expressions'"
          class="vbtn bg-fill"
          @click="b.vUpd({ gal: !v?.gal })"
        >
          <span class="ms text-[20px]">mood</span>
        </button>
        <button aria-label="Voice settings" data-tip="Voice settings" class="vbtn" :style="{ background: v?.set ? 'var(--accent-soft)' : 'var(--fill)' }" @click="b.vUpd({ set: !v?.set })">
          <span class="ms text-[20px]">tune</span>
        </button>
        <button aria-label="Minimize" data-tip="Minimize" class="vbtn flex-none bg-fill hover:bg-hover" @click="b.vMin()">
          <span class="ms text-[20px]">close_fullscreen</span>
        </button>
      </div>
    </template>

    <template v-if="v">
      <div class="flex flex-none flex-col items-center gap-0.5 px-4 pb-2 pt-1">
        <VoiceStage :st="eff" :size="stageSize" />
        <span class="font-[650]">{{ stL }}</span>
      </div>

      <div v-if="v.gal" class="grid max-h-[190px] flex-none gap-1.5 overflow-y-auto px-3.5 pb-2.5 [grid-template-columns:repeat(auto-fill,minmax(74px,1fr))] [scrollbar-width:none]">
        <button
          v-for="k in BSTATES"
          :key="k"
          class="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-0 px-0.5 pb-1.5 pt-2"
          :style="{ background: v.st === k ? 'var(--accent-soft)' : 'transparent' }"
          @click="b.vUpd({ st: k })"
        >
          <BubblesMascot :size="48" :state="k" />
          <span class="text-center text-[.66em] leading-[1.2] text-text2">{{ STATE_LABEL[k] }}</span>
        </button>
      </div>

      <ScrollArea ref="scroller" content-class="px-4 pb-3.5 pt-1.5">
        <div v-if="!v.set" class="flex flex-col gap-2">
          <div v-if="!v.msgs.length" class="px-2.5 pt-2 text-center text-[.86em] text-text3">
            {{ isMock ? 'Try “What tasks do I have today?” Replies are simulated until the voice backend is connected.' : 'Ask about your day, or anything else · Claude answers through Aureon. Changes to your workspace are proposed for you to confirm.' }}
          </div>
          <div v-for="m in v.msgs" :key="m.key" class="flex flex-col gap-0.5" :style="{ alignItems: m.who === 'you' ? 'flex-end' : 'flex-start' }">
            <span class="px-1.5 text-[.68em] text-text3">{{ m.who === 'you' ? 'You' : 'Bubbles' }}</span>
            <div
              class="max-w-[84%] rounded-2xl px-[13px] py-[9px] text-[.9em] leading-[1.45]"
              :style="{
                background: m.who === 'you' ? 'var(--accent)' : 'var(--fill)',
                color: m.who === 'you' ? 'var(--on-accent)' : 'var(--text)',
                animation: 'upIn .2s',
              }"
            >
              {{ m.text }}
            </div>
          </div>
          <div v-if="v.partial" class="w-fit max-w-[84%] self-end rounded-2xl border border-dashed border-line px-[13px] py-[9px] text-[.9em] italic text-text2">{{ v.partial }}…</div>
          <div v-if="v.proposal" role="alertdialog" aria-label="Confirm action" class="flex flex-col gap-2 rounded-r2 p-3" style="border: 1.5px solid var(--accent); background: var(--glass-strong)">
            <span class="text-[.76em] font-[650] text-accent">Bubbles wants to make these changes</span>
            <div v-for="(p, i) in v.proposal.items" :key="i" class="flex items-center gap-2.5">
              <span class="ms text-[19px] text-accent">{{ p.i }}</span>
              <span class="flex flex-col">
                <span class="text-[.88em] font-semibold">{{ p.t }}</span>
                <span class="text-[.76em] text-text2">{{ p.sub }}</span>
              </span>
            </div>
            <div class="flex justify-end gap-2">
              <button class="h-[34px] cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="b.vConfirm(false)">Cancel</button>
              <button class="h-[34px] cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="b.vConfirm(true)">Confirm</button>
            </div>
          </div>
        </div>

        <div v-else class="flex flex-col gap-3">
          <span class="text-[.76em] font-[550] text-text2">Language</span>
          <div class="seg">
            <button v-for="o in LANGS" :key="o.k" :style="segStyle(v.lang === o.k)" @click="b.vUpd({ lang: o.k, step: 0 })">{{ o.l }}</button>
          </div>
          <span v-if="v.lang === 'hi'" class="text-[.76em] text-text3">No Hindi sample script yet, so replies fall back to English.</span>

          <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
            <div class="vrow">
              <span class="vlabel"><span class="text-[.88em]">Voice</span></span>
              <select v-model="b.vs.voice" aria-label="Voice" class="h-8 rounded-lg border border-sep bg-glass-strong px-2 text-[.84em]">
                <option v-for="x in ['Aria · warm', 'Kiran · calm', 'Meera · bright']" :key="x" :value="x">{{ x }}</option>
              </select>
            </div>
            <div class="vrow">
              <span class="vlabel"><span class="text-[.88em]">Speaking speed</span></span>
              <span class="flex items-center gap-2">
                <input v-model.number="b.vs.speed" type="range" min="0.6" max="1.6" step="0.1" aria-label="Speaking speed" class="w-[120px]" style="accent-color: var(--accent)" />
                <span class="min-w-[44px] text-[.76em] text-text2">{{ b.vs.speed.toFixed(1) }}×</span>
              </span>
            </div>
            <div class="vrow">
              <span class="vlabel"><span class="text-[.88em]">Volume</span></span>
              <span class="flex items-center gap-2">
                <input v-model.number="b.vs.vol" type="range" min="0" max="1" step="0.05" aria-label="Volume" class="w-[120px]" style="accent-color: var(--accent)" />
                <span class="min-w-[44px] text-[.76em] text-text2">{{ Math.round(b.vs.vol * 100) }}%</span>
              </span>
            </div>
            <div class="vrow">
              <span class="vlabel"><span class="text-[.88em]">Mascot animation</span></span>
              <span class="flex items-center gap-2">
                <input
                  :value="bubInt"
                  type="range"
                  min="0"
                  max="1.6"
                  step="0.1"
                  aria-label="Mascot animation"
                  class="w-[120px]"
                  style="accent-color: var(--accent)"
                  @input="theme.patch({ bub: +($event.target as HTMLInputElement).value })"
                />
                <span class="min-w-[44px] text-[.76em] text-text2">{{ bubDisp }}</span>
              </span>
            </div>
            <div class="vrow">
              <span class="vlabel"><span class="text-[.88em]">Talk mode</span></span>
              <div class="seg">
                <button :style="segStyle(b.vs.mode === 'continuous')" @click="b.vs.mode = 'continuous'">Continuous</button>
                <button :style="segStyle(b.vs.mode === 'ptt')" @click="b.vs.mode = 'ptt'">Push to talk</button>
              </div>
            </div>
            <div v-for="r in TOGGLES" :key="r.k" class="vrow">
              <span class="vlabel">
                <span class="text-[.88em]">{{ r.label }}</span>
                <span v-if="r.sub" class="text-[.74em] text-text3">{{ r.sub }}</span>
              </span>
              <button
                role="switch"
                :aria-checked="!!b.vs[r.k]"
                :aria-label="r.label"
                class="h-[26px] w-[42px] flex-none cursor-pointer rounded-[13px] border-0 p-0.5"
                :style="{ background: b.vs[r.k] ? 'var(--accent)' : 'var(--fill)', transition: 'background .2s' }"
                @click="toggle(r.k)"
              >
                <span class="block h-[22px] w-[22px] rounded-full bg-white" :style="{ boxShadow: 'var(--sh-sm)', transform: `translateX(${b.vs[r.k] ? 16 : 0}px)`, transition: 'transform var(--dur)' }" />
              </button>
            </div>
            <div class="vrow">
              <span class="vlabel">
                <span class="text-[.88em]">Microphone</span>
                <span class="text-[.74em] text-text3">{{ isMock ? 'Not requested · simulated session' : 'Your browser asks the first time you tap the mic' }}</span>
              </span>
            </div>
          </div>
          <button class="flex h-[34px] cursor-pointer items-center gap-1.5 self-start rounded-[17px] border-0 bg-fill px-3.5 text-[.84em] font-[550]" @click="b.saveConv()">
            <span class="ms text-[18px]">markdown</span>Save conversation as a Markdown note
          </button>
        </div>
      </ScrollArea>

      <div v-if="v.kb" class="flex flex-none gap-2 px-3.5 pt-2">
        <input
          :value="v.input"
          aria-label="Message Bubbles"
          placeholder="Type to Bubbles…"
          class="h-10 min-w-0 flex-1 rounded-[20px] border border-sep bg-fill px-3.5"
          @input="b.vUpd({ input: ($event.target as HTMLInputElement).value })"
          @keydown="onKey"
        />
        <button aria-label="Send" class="grid h-10 w-10 cursor-pointer place-items-center rounded-full border-0 bg-accent text-on-accent" @click="b.vSend()">
          <span class="ms text-[20px]">arrow_upward</span>
        </button>
      </div>

      <div class="flex flex-none items-center justify-center gap-3.5 px-4 pb-[18px] pt-3">
        <button
          :aria-label="v.muted ? 'Unmute microphone' : 'Mute microphone'"
          :data-tip="v.muted ? 'Unmute microphone' : 'Mute microphone'"
          class="cbtn"
          :style="{ background: v.muted ? 'var(--accent-soft)' : 'var(--fill)' }"
          @click="b.vUpd({ muted: !v.muted })"
        >
          <span class="ms text-[22px]">{{ v.muted ? 'mic_off' : 'mic' }}</span>
        </button>
        <button aria-label="Keyboard input" data-tip="Type instead" class="cbtn" :style="{ background: v.kb ? 'var(--accent-soft)' : 'var(--fill)' }" @click="b.vUpd({ kb: !v.kb })">
          <span class="ms text-[22px]">keyboard</span>
        </button>
        <button
          :aria-label="micL"
          :data-tip="micL"
          class="grid h-[66px] w-[66px] cursor-pointer place-items-center rounded-full border-0 text-on-accent active:scale-[.94]"
          :style="{ background: micBg, boxShadow: '0 4px 12px color-mix(in oklch, var(--accent) 22%, transparent)' }"
          @click="b.vMic()"
        >
          <span class="ms text-[30px]">{{ micI }}</span>
        </button>
        <button :aria-label="v.speaker ? 'Speaker off' : 'Speaker on'" :data-tip="v.speaker ? 'Speaker off' : 'Speaker on'" class="cbtn bg-fill" @click="b.vUpd({ speaker: !v.speaker })">
          <span class="ms text-[22px]">{{ v.speaker ? 'volume_up' : 'volume_off' }}</span>
        </button>
        <button aria-label="End conversation" data-tip="End" class="cbtn bg-bad text-white" @click="b.vEnd()">
          <span class="ms text-[22px]">call_end</span>
        </button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.vbtn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.cbtn {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.seg {
  display: flex;
  padding: 2px;
  border-radius: 10px;
  background: var(--fill);
  flex: none;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.seg > button {
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 8px;
  font-size: 0.8em;
  font-weight: 550;
  cursor: pointer;
  white-space: nowrap;
  flex: none;
}
.vrow {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--sep);
  flex-wrap: wrap;
}
.vlabel {
  flex: 1;
  min-width: 150px;
  display: flex;
  flex-direction: column;
}
</style>
