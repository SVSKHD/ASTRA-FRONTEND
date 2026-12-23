<script setup lang="ts">
/** Delete every fitness record of this account on Aureon (typed confirmation; can't be undone). */
import { ref } from 'vue'
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useFitness } from '../store'

const ui = useUi()
const fit = useFitness()
const PHRASE = 'delete all my fitness data'
const v = ref('')
const busy = ref(false)
async function del() {
  if (v.value.trim().toLowerCase() !== PHRASE) return
  busy.value = true
  const ok = await fit.deleteAll()
  busy.value = false
  if (ok) {
    ui.close('fitDeleteAll')
    ui.close('fitSettings')
  }
}
</script>

<template>
  <MiniDialog name="fitDeleteAll" label="Delete all fitness data" role="alertdialog" :scroll="false">
    <span class="grid h-11 w-11 place-items-center rounded-[13px] text-bad" style="background: color-mix(in oklch, var(--bad) 15%, transparent)"><span class="ms text-[24px]">delete_forever</span></span>
    <span class="text-[1.05em] font-[680]">Delete all your fitness data?</span>
    <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]">Workouts, sets, routines, programs, schedule, custom exercises, favorites, measurements and AI settings are deleted on Aureon for this account. Calendar entries and to-dos made from your schedule are removed too. This can’t be undone; export first if you want a copy.</span>
    <label class="flex flex-col gap-1.5">
      <span class="text-[.8em] text-text2">Type <b class="text-text">{{ PHRASE }}</b> to confirm</span>
      <input v-model="v" class="field" autocomplete="off" spellcheck="false" @keydown.enter="del" />
    </label>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" @click="ui.close('fitDeleteAll')">Cancel</button>
      <button class="btn btn-danger" :disabled="v.trim().toLowerCase() !== PHRASE || busy" @click="del">{{ busy ? 'Deleting…' : 'Delete everything' }}</button>
    </div>
  </MiniDialog>
</template>
