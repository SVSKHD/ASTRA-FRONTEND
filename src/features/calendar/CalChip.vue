<script setup lang="ts">
/** A calendar item chip in month cells (full) and the week/day all-day row. */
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
    :draggable="chip.drag"
    class="flex w-full min-w-0 cursor-pointer items-center gap-[3px] rounded-[5px] border-0 px-1 py-px text-left leading-[1.4] text-text"
    :class="full ? 'flex-none hover:brightness-[.96]' : ''"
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
