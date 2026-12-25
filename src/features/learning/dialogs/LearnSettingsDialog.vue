<script setup lang="ts">
/**
 * Learning settings, stored on Aureon: Memory Lab review intervals, revision suggestions (always
 * with approval), the optional AI switch, the mentor's language; export and delete everything.
 */
import { computed, onMounted, ref, watch } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { loadVoices, voicesFor, type VoiceInfo } from '../speech'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useUi } from '@/stores/ui'
import { useLearning } from '../store'
import { parseIntervals } from '../engine'

const ui = useUi()
const L = useLearning()
const text = ref('')
/* the device's voices for the mentor's language (none for Telugu on many devices: said, not faked) */
const all = ref<SpeechSynthesisVoice[]>([])
onMounted(async () => (all.value = await loadVoices()))
const lang = computed(() => L.prefs?.mentor_language ?? 'en')
const voices = computed<VoiceInfo[]>(() => voicesFor(lang.value, all.value))
const voiceOptions = computed(() => [{ value: '', label: 'Device default' }, ...voices.value.map((v) => ({ value: v.name, label: `${v.name}${v.local ? '' : ' (online)'}` }))])
const setVoice = (v: string) => L.savePrefs({ voice: { ...(L.prefs?.voice ?? {}), [lang.value]: v } })
const bad = ref('')
watch(
  () => L.prefs?.intervals,
  (v) => (text.value = (v ?? []).join(', ')),
  { immediate: true },
)
async function saveIntervals() {
  const v = parseIntervals(text.value)
  if (!v) {
    bad.value = 'Use increasing whole days between 1 and 365, e.g. 1, 3, 7, 14, 30, 60.'
    return
  }
  bad.value = ''
  if (v.join() !== L.prefs?.intervals.join()) await L.savePrefs({ intervals: v })
}
</script>

<template>
  <GlassDialog name="learnSettings" label="Learning settings" icon="tune" size="M" tall>
    <p v-if="!L.prefs" class="m-0 text-[.86em] text-text2">Settings load from Aureon when the Learning tab opens.</p>
    <template v-else>
      <section class="flex flex-col gap-2.5">
        <h3 class="label m-0">Memory Lab reviews</h3>
        <label class="flex flex-col gap-1.5">
          <span class="text-[.86em] text-text2">Days between reviews of a card, stage by stage. Each card then adapts: forgetting brings it back sooner, an easy recall pushes it further.</span>
          <input v-model="text" class="field" inputmode="numeric" autocomplete="off" spellcheck="false" aria-describedby="lint" @blur="saveIntervals" @keydown.enter="saveIntervals" />
        </label>
        <span id="lint" class="text-[.78em]" :class="bad ? 'text-bad' : 'text-text3'">{{ bad || 'First review on the day you add a card, then after each of these.' }}</span>
        <div class="flex flex-wrap items-center gap-3">
          <span class="min-w-[9em] flex-1 text-[.92em]">Revision suggestions</span>
          <SegmentedControl
            :model-value="L.prefs.revision_suggestions"
            label="Revision suggestions"
            small
            :options="[{ k: 'ask', l: 'Ask me' }, { k: 'off', l: 'Off' }]"
            @update:model-value="(v) => L.savePrefs({ revision_suggestions: v as 'ask' | 'off' })"
          />
        </div>
        <span class="text-[.78em] text-text3">A suggested revision task or Timeline session is only created after you approve it.</span>
      </section>

      <section class="flex flex-col gap-2.5">
        <h3 class="label m-0">AI (optional)</h3>
        <p class="m-0 text-[.84em] leading-relaxed text-text2">Scores, review schedules, curriculum order and code checks never use AI. With this on, the mentor, hints, teach-back feedback and generated exercises may send the lesson and your code to the AI provider configured on Aureon. Each call is shown in the activity panel with its model and tokens.</p>
        <div class="flex items-center gap-3">
          <span class="flex-1 text-[.92em] font-[600]">Allow AI assistance in Learning</span>
          <SwitchToggle :model-value="L.prefs.ai_enabled" label="Allow AI assistance in Learning" @update:model-value="(v: boolean) => L.savePrefs({ ai_enabled: v })" />
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <span class="min-w-[9em] flex-1 text-[.92em]">Mentor language</span>
          <SegmentedControl
            :model-value="L.prefs.mentor_language"
            label="Mentor language"
            small
            :options="[{ k: 'en', l: 'English' }, { k: 'te', l: 'తెలుగు' }]"
            @update:model-value="(v) => L.savePrefs({ mentor_language: v as 'en' | 'te' })"
          />
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <span class="min-w-[9em] flex-1 text-[.92em]">Mentor voice</span>
          <MenuSelect v-if="voices.length" :model-value="L.prefs.voice?.[lang] ?? ''" variant="chip" label="Mentor voice" :options="voiceOptions" @update:model-value="setVoice" />
          <span v-else class="text-[.84em] text-text3">{{ lang === 'te' ? 'No Telugu voice on this device' : 'No voices in this browser' }}</span>
        </div>
        <span class="text-[.78em] text-text3">Spoken answers use this device’s own voices; nothing is sent to a voice service.</span>
      </section>

      <section class="flex flex-col gap-2">
        <h3 class="label m-0">Your data</h3>
        <p class="m-0 text-[.84em] text-text2">Learning data lives on your Aureon server, only for your account.</p>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-quiet" @click="L.exportAll()"><span class="ms text-[18px]">download</span>Export everything</button>
          <button class="btn btn-quiet text-bad" @click="ui.open('learnDeleteAll')"><span class="ms text-[18px]">delete_forever</span>Delete all learning data</button>
        </div>
      </section>
    </template>
  </GlassDialog>
</template>
