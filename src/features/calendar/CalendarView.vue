<script setup lang="ts">
/** Calendar tab: month, day/week grid, year and agenda views, sliding between pages. */
import { onBeforeUnmount } from 'vue'
import { useCalendar } from './store'
import CalMonth from './CalMonth.vue'
import CalGrid from './CalGrid.vue'
import CalYear from './CalYear.vue'
import CalAgenda from './CalAgenda.vue'

const cal = useCalendar()
// don't replay the page slide when the tab is shown again
onBeforeUnmount(() => (cal.dir = 0))
function endDrag() {
  cal.dragOver = null
}
</script>

<template>
  <div :key="cal.view + cal.anchor" class="h-full" :style="{ animation: cal.anim }" @dragend="endDrag">
    <CalMonth v-if="cal.view === 'month'" />
    <CalGrid v-else-if="cal.view === 'week' || cal.view === 'day'" />
    <CalYear v-else-if="cal.view === 'year'" />
    <CalAgenda v-else />
  </div>
</template>
