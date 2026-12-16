<script setup lang="ts">
/**
 * A calendar item chip in month cells (full) and the week/day all-day row.
 * Month chips move with the pointer drag in monthDrag.ts (mouse and touch); the week/day row keeps
 * the browser's drag and drop.
 */
import type { CalItem, Chip } from './items'
import { openItem } from './items'
import { useCalendar } from './store'

const props = defineProps<{ chip: Chip; item: CalItem; ds: string; full?: boolean }>()
const cal = useCalendar()

function onDragStart(e: DragEvent) {
  cal.startDrag(props.item.k, props.item.id)
  e.dataTransfer?.setData('text/plain', props.item.k + ':' + props.item.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onClick(e: MouseEvent) {
  e.stopPropagation()
  openItem(props.item, props.ds)
}
</script>

<template>
  <button
    :draggable="chip.drag && !full"
    :data-cal-item="full && chip.drag ? item.k + '|' + item.id + '|' + ds : undefined"
    class="flex w-full min-w-0 cursor-pointer items-center gap-[3px] rounded-[5px] border-0 px-1 py-px text-left leading-[1.4] text-text"
    :class="full ? 'cal-mchip flex-none hover:brightness-[.96]' : ''"
    :style="{ background: chip.bg, fontSize: chip.fs, fontWeight: chip.fw, opacity: chip.op }"
    @dragstart="onDragStart"
    @click="onClick"
  >
    <span
      v-if="chip.dot"
      class="h-[7px] w-[7px] flex-none rounded-full"
      :style="{ border: `1.5px solid ${chip.c}`, background: chip.dotFill }"
    />
    <span v-if="chip.icon" class="ms text-[12px]" :style="{ color: chip.c }">{{ chip.icon }}</span>
    <span v-if="full && chip.time" class="flex-none font-medium text-text2">{{ chip.time }}</span>
    <span class="truncate" :class="full ? 'min-w-0' : ''" :style="{ textDecoration: chip.strike }">{{ chip.title }}</span>
    <template v-if="full">
      <span v-for="tl in chip.tail" :key="tl" class="ms text-[11px] text-text3">{{ tl }}</span>
    </template>
  </button>
</template>

<style>
/* month chips: roomier, and no long-press callout or text selection while dragging on touch */
.cal-mchip {
  min-height: 22px;
  padding: 2px 6px !important;
  border-radius: 7px !important;
  -webkit-touch-callout: none;
  user-select: none;
  -webkit-user-select: none;
}
.cal-mchip[data-cal-item] {
  cursor: grab;
}
html.cal-dragging,
html.cal-dragging * {
  cursor: grabbing !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
</style>
