<script setup lang="ts">
/**
 * Places settings: which place-data provider Aureon uses, the Trip Assistant (server switch,
 * consent, each action on its own, model tier, budget), export and delete-all. Nothing is sent to
 * an AI provider unless the server allows it, the person consented, and that action is on.
 */
import { computed } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { AI_ACTION } from '../labels'
import { AI_ACTIONS, PYTHON_ONLY, type AiAction } from '../types'
import { usePlaces } from '../store'

const ui = useUi()
const pl = usePlaces()
void pl.load()
const ai = computed(() => pl.aiPrefs)
const AI_ONLY = AI_ACTIONS.filter((a) => !PYTHON_ONLY.includes(a))
const model = computed({
  get: () => ai.value?.model ?? 'fast',
  set: (v: 'fast' | 'capable') => void pl.setAi({ model: v }),
})
const setAction = (a: AiAction, v: boolean) => pl.setAi({ actions: { ...(ai.value?.actions ?? {}), [a]: v } })
</script>

<template>
  <GlassDialog name="placesSettings" label="Places settings" icon="tune" size="M">
    <section class="flex flex-col gap-2">
      <span class="label">Place details</span>
      <div class="prov">
        <span class="ms text-[20px]" :class="pl.providers?.google.configured ? 'text-ok' : 'text-text3'">{{ pl.providers?.google.configured ? 'check_circle' : 'radio_button_unchecked' }}</span>
        <span class="min-w-0 flex-1"><b>Google Maps</b><br /><span class="text-[.84em] text-text2">{{ pl.providers?.google.configured ? 'Set up in Aureon. Ratings, opening hours and photos come from Google.' : 'Not set up. Add GOOGLE_MAPS_API_KEY to Aureon’s .env (then restart Aureon) for ratings, opening hours and Google photos.' }}</span></span>
      </div>
      <div class="prov">
        <span class="ms text-[20px]" :class="pl.providers?.osm.enabled ? 'text-ok' : 'text-text3'">{{ pl.providers?.osm.enabled ? 'check_circle' : 'radio_button_unchecked' }}</span>
        <span class="min-w-0 flex-1"><b>OpenStreetMap + Wikimedia Commons</b><br /><span class="text-[.84em] text-text2">Free fallback: names, addresses, locations and openly licensed photos (© OpenStreetMap contributors).</span></span>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <span class="label">Trip Assistant (optional AI)</span>
      <p v-if="!ai" class="m-0 text-[.88em] text-text2">Loading…</p>
      <template v-else>
        <p v-if="!ai.enabled_globally" class="box">The Trip Assistant is off on this Aureon server (PLACES_AI_ENABLED). Everything else works without it.</p>
        <p class="m-0 text-[.84em] leading-normal text-text2">It only runs when you tap an action in a trip. It sends the trip’s place names, types, days and rough locations (never your notes, unless you type instructions) to Claude through Aureon. Suggestions are checked against the place-data provider and only added when you choose them. Ordering and conflicts are worked out without AI.</p>
        <div class="flex items-center gap-3">
          <span class="flex-1 text-[.92em] font-[600]">Allow sending trip details to the AI</span>
          <SwitchToggle :model-value="ai.consent" label="Allow sending trip details to the AI" @update:model-value="(v: boolean) => pl.setAi({ consent: v })" />
        </div>
        <div class="flex flex-col gap-2" :class="{ 'opacity-50': !ai.consent }">
          <div v-for="a in AI_ONLY" :key="a" class="flex items-center gap-3">
            <span class="ms text-[18px] text-text3">{{ AI_ACTION[a].i }}</span>
            <span class="flex-1 text-[.9em]">{{ AI_ACTION[a].l }}</span>
            <SwitchToggle :model-value="!!ai.actions[a]" :label="AI_ACTION[a].l" :disabled="!ai.consent" @update:model-value="(v: boolean) => setAction(a, v)" />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <span class="flex-1 text-[.9em]">Model</span>
          <SegmentedControl v-model="model" :options="[{ k: 'fast', l: 'Fast, low cost' }, { k: 'capable', l: 'More capable' }]" label="Model" small />
        </div>
        <p class="m-0 text-[.8em] text-text2">Budget: ${{ ai.budget.spent_usd.toFixed(4) }} of ${{ ai.budget.limit_usd.toFixed(2) }} used{{ ai.budget.limit_usd ? '' : ' (no budget set in Aureon, so nothing is sent)' }}. Every run, with its model, tokens and cost, is in the trip’s Assistant tab and in Aureon’s Observatory.</p>
      </template>
    </section>

    <section class="flex flex-col gap-2">
      <span class="label">Your data</span>
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-quiet" @click="pl.exportAll()"><span class="ms text-[18px]">download</span>Export everything</button>
        <button class="btn btn-quiet text-bad" @click="ui.open('placesDeleteAll')"><span class="ms text-[18px]">delete_forever</span>Delete all places and trips</button>
      </div>
    </section>
  </GlassDialog>
</template>

<style scoped>
.prov {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  border-radius: var(--r2);
  background: var(--fill);
  padding: 10px 12px;
  font-size: 0.92em;
}
.box {
  margin: 0;
  border-radius: var(--r2);
  background: var(--fill);
  padding: 10px 12px;
  font-size: 0.86em;
}
</style>
