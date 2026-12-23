<script setup lang="ts">
/** Confirm deleting a place, several places, a trip or a collection (never window.confirm). */
import { computed, ref } from 'vue'
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ kind: 'place' | 'places' | 'trip' | 'collection'; id?: string; ids?: string[] }>(), { id: '', ids: () => [] })
const ui = useUi()
const pl = usePlaces()
const busy = ref(false)
const what = computed(() => {
  if (props.kind === 'place') return { t: `Delete ${pl.place(props.id)?.name ?? 'this place'}?`, b: 'It’s removed from your places, collections and trips. Calendar entries made for it stay until you remove them.' }
  if (props.kind === 'places') return { t: `Delete ${props.ids.length} places?`, b: 'They’re removed from your places, collections and trips.' }
  if (props.kind === 'trip') return { t: `Delete ${pl.trip(props.id)?.name ?? 'this trip'}?`, b: 'The trip, its days and its Calendar entries and reminders are removed. Your saved places stay.' }
  return { t: `Delete the collection ${pl.collection(props.id)?.name ?? ''}?`, b: 'The places in it stay saved.' }
})
async function go() {
  busy.value = true
  let ok = true
  if (props.kind === 'place') {
    const p = pl.place(props.id)
    ok = !!p && (await pl.deletePlace(p))
    if (ok) ui.close('place')
  } else if (props.kind === 'places') await pl.bulk('delete', props.ids)
  else if (props.kind === 'trip') {
    const t = pl.trip(props.id)
    ok = !!t && (await pl.deleteTrip(t))
    if (ok) ui.close('trip')
  } else {
    const c = pl.collection(props.id)
    if (c) await pl.deleteCollection(c)
    ui.close('placeCollections')
  }
  busy.value = false
  if (ok) ui.close('placesConfirm')
}
</script>

<template>
  <MiniDialog name="placesConfirm" :label="what.t" role="alertdialog" :scroll="false">
    <span class="text-[1.05em] font-[680]">{{ what.t }}</span>
    <span class="text-[.88em] leading-normal text-text2">{{ what.b }} This can’t be undone.</span>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" @click="ui.close('placesConfirm')">Cancel</button>
      <button class="btn btn-danger" :disabled="busy" @click="go">{{ busy ? 'Deleting…' : 'Delete' }}</button>
    </div>
  </MiniDialog>
</template>
