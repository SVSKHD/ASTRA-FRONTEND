<script setup lang="ts">
/** Places tools in the Timeline toolbar: add a place, plan a trip, settings (one menu on narrow phones). */
import { useUi } from '@/stores/ui'

const ui = useUi()
function more(e: MouseEvent) {
  ui.openMenu(e, [
    { icon: 'luggage', label: 'Plan a trip', run: () => ui.open('tripEdit', {}) },
    { icon: 'tune', label: 'Places settings', run: () => ui.open('placesSettings') },
  ])
}
</script>

<template>
  <div class="flex items-center gap-1">
    <button class="icon-btn" aria-label="Add a place" data-tip="Add a place (paste a Maps link)" @click="ui.open('placeAdd', {})"><span class="ms text-[21px]">add_location_alt</span></button>
    <template v-if="ui.width >= 400">
      <button class="icon-btn" aria-label="Plan a trip" data-tip="Plan a trip" @click="ui.open('tripEdit', {})"><span class="ms text-[21px]">luggage</span></button>
      <button class="icon-btn" aria-label="Places settings" data-tip="Trip Assistant, export, delete" @click="ui.open('placesSettings')"><span class="ms text-[21px]">tune</span></button>
    </template>
    <button v-else class="icon-btn" aria-label="More Places tools" @click="more"><span class="ms text-[21px]">more_horiz</span></button>
  </div>
</template>
