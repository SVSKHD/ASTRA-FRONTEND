<script setup lang="ts">
/**
 * A stop in the trip planner: photo, name, planned time and duration (only if set), status.
 * Drag it by the handle (the rest of the card keeps the row's swipe); Alt+arrows move it from the
 * keyboard; the ••• menu has every action. In selection mode a tap selects.
 */
import { computed } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { fmtTime } from '@/lib/date'
import PlacePhoto from './PlacePhoto.vue'
import { STOP_STATUS } from './labels'
import { fmtMin } from './engine'
import type { Place, Stop } from './types'
import { usePlaces } from './store'

const props = defineProps<{ s: Stop; p: Place | null; selectable?: boolean; selected?: boolean; dragging?: boolean; conflict?: boolean; leg?: string }>()
const emit = defineEmits<{ open: []; menu: [e: MouseEvent]; select: []; grab: [e: PointerEvent]; key: [e: KeyboardEvent] }>()
const pl = usePlaces()
const src = computed(() => (props.p ? pl.photoUrl(props.p, 0, 480) : null))
const when = computed(() => [props.s.time ? fmtTime(props.s.time) : '', props.s.duration_min ? fmtMin(props.s.duration_min) : ''].filter(Boolean).join(' · '))
</script>

<template>
  <article class="sc" :class="[s.status, { sel: selected, drag: dragging, cf: conflict }]" :data-stop="s.id">
    <button class="hit" type="button" :aria-label="selectable ? `${selected ? 'Deselect' : 'Select'} ${p?.name ?? 'stop'}` : `Edit ${p?.name ?? 'stop'}`" :aria-pressed="selectable ? !!selected : undefined" @click="selectable ? emit('select') : emit('open')">
      <PlacePhoto :src="src" alt="" :category="p?.category ?? 'other'" ratio="4 / 3" />
      <span class="body">
        <span class="nm">{{ p?.name ?? 'Removed place' }}</span>
        <span class="mt">{{ when || 'No time set' }}</span>
      </span>
    </button>
    <span v-if="s.status !== 'planned'" class="st"><span class="ms text-[14px]">{{ STOP_STATUS[s.status].i }}</span>{{ STOP_STATUS[s.status].l }}</span>
    <span v-if="conflict" class="ms cfi" aria-label="Has a scheduling conflict" role="img">warning</span>
    <CheckBox v-if="selectable" class="ck" :model-value="!!selected" :label="`Select ${p?.name ?? 'stop'}`" @update:model-value="emit('select')" />
    <template v-else>
      <button class="grab" type="button" :aria-label="`Move ${p?.name ?? 'stop'}: drag, or Alt and arrow keys`" data-tip="Drag to move" @pointerdown="emit('grab', $event)" @keydown="emit('key', $event)"><span class="ms text-[18px]">drag_indicator</span></button>
      <button class="more" type="button" :aria-label="`${p?.name ?? 'Stop'} options`" @click="emit('menu', $event)"><span class="ms text-[18px]">more_horiz</span></button>
    </template>
    <span v-if="leg" class="leg" :title="'Estimated: straight-line distance, not a route'">{{ leg }}</span>
  </article>
</template>

<style scoped>
.sc {
  position: relative;
  width: clamp(150px, 40vw, 184px);
  user-select: none;
}
.hit {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 6px;
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.hit :deep(.ph) {
  border-radius: var(--r2);
}
.body {
  display: flex;
  flex-direction: column;
  padding: 0 2px;
}
.nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 650;
  font-size: 0.9em;
}
.mt {
  font-size: 0.76em;
  color: var(--text2);
}
.visited .hit :deep(.ph),
.skipped .hit :deep(.ph) {
  filter: saturate(0.4);
  opacity: 0.75;
}
.skipped .nm {
  text-decoration: line-through;
  color: var(--text2);
}
.st {
  position: absolute;
  left: 6px;
  bottom: 44px;
  display: flex;
  align-items: center;
  gap: 3px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.5);
  padding: 1px 7px 1px 5px;
  font-size: 11px;
  color: #fff;
}
.grab,
.more {
  position: absolute;
  top: 6px;
  display: grid;
  height: 30px;
  width: 30px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.4);
  color: #fff;
  cursor: pointer;
}
.grab {
  left: 6px;
  cursor: grab;
  /* the handle, not the card, owns the drag gesture */
  touch-action: none;
}
.more {
  right: 6px;
}
.ck {
  position: absolute;
  right: 8px;
  top: 8px;
}
.sel .hit :deep(.ph) {
  outline: 2.5px solid var(--accent);
  outline-offset: 2px;
}
.drag {
  opacity: 0.35;
}
.cf .hit :deep(.ph) {
  outline: 2px solid var(--warn);
  outline-offset: 1px;
}
.cfi {
  position: absolute;
  right: 42px;
  top: 10px;
  font-size: 18px;
  color: var(--warn);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));
}
.leg {
  display: block;
  margin-top: 2px;
  padding: 0 2px;
  font-size: 0.72em;
  color: var(--text3);
}
</style>
