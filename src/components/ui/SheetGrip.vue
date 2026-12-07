<script setup lang="ts">
/**
 * The grip at the top of a bottom sheet (phones). Drag it down to close, up to expand;
 * tap it to switch between the sheet's own height and full height. While a release would
 * close the sheet, the bar bends into a chevron.
 * Pass the object returned by useSheetDrag().
 */
import type { useSheetDrag } from '@/interaction/sheetDrag'

defineProps<{ drag: ReturnType<typeof useSheetDrag>; expandable?: boolean }>()
</script>

<template>
  <component
    :is="expandable ? 'button' : 'div'"
    :type="expandable ? 'button' : undefined"
    class="sheet-grip"
    :class="{ on: drag.dragging.value, armed: drag.armed.value }"
    :aria-label="expandable ? (drag.expanded.value ? 'Shrink sheet' : 'Expand sheet') : undefined"
    :aria-expanded="expandable ? drag.expanded.value : undefined"
    :aria-hidden="expandable ? undefined : 'true'"
    v-on="drag.grip"
  >
    <span class="bar"><i /><i /></span>
  </component>
</template>

<style scoped>
.sheet-grip {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 50%;
  width: 96px;
  height: 24px;
  margin-left: -48px;
  padding: 0;
  border: 0;
  background: transparent;
  display: grid;
  place-items: start center;
  cursor: grab;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}
.bar {
  display: flex;
  margin-top: 6px;
  opacity: 0.42;
  transition: opacity 0.18s ease;
}
/* two halves meeting in the middle, so the bar can bend into a chevron */
.bar > i {
  display: block;
  width: 18px;
  height: 5px;
  background: var(--text3);
  transition:
    transform 0.32s cubic-bezier(0.3, 1.5, 0.5, 1),
    width 0.32s cubic-bezier(0.3, 1.5, 0.5, 1);
}
.bar > i:first-child {
  border-radius: 3px 0 0 3px;
  transform-origin: right center;
}
.bar > i:last-child {
  border-radius: 0 3px 3px 0;
  transform-origin: left center;
}
.sheet-grip.on .bar,
.sheet-grip:active .bar {
  opacity: 0.7;
}
.sheet-grip.on .bar > i {
  width: 21px;
}
.sheet-grip.armed .bar {
  opacity: 0.85;
}
.sheet-grip.armed .bar > i {
  width: 14px;
  border-radius: 3px;
}
.sheet-grip.armed .bar > i:first-child {
  transform: translateX(1.2px) rotate(18deg);
}
.sheet-grip.armed .bar > i:last-child {
  transform: translateX(-1.2px) rotate(-18deg);
}
.sheet-grip:focus-visible {
  outline: none;
}
.sheet-grip:focus-visible .bar {
  opacity: 0.9;
  border-radius: 3px;
  box-shadow: 0 0 0 2px var(--accent);
}
@media (prefers-reduced-motion: reduce) {
  .bar > i {
    transition: none;
  }
}
</style>
