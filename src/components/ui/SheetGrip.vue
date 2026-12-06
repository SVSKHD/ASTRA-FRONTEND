<script setup lang="ts">
/**
 * The grip at the top of a bottom sheet (phones). Drag it down to close, up to expand;
 * tap it to switch between the sheet's own height and full height.
 * Pass the object returned by useSheetDrag().
 */
import type { useSheetDrag } from '@/interaction/sheetDrag'

defineProps<{ drag: ReturnType<typeof useSheetDrag>; expandable?: boolean }>()
</script>

<template>
  <button
    v-if="expandable"
    type="button"
    class="sheet-grip"
    :aria-label="drag.expanded.value ? 'Shrink sheet' : 'Expand sheet'"
    :aria-expanded="drag.expanded.value"
    v-on="drag.grip"
  >
    <span :class="{ on: drag.dragging.value }" />
  </button>
  <div v-else class="sheet-grip" aria-hidden="true" v-on="drag.grip"><span :class="{ on: drag.dragging.value }" /></div>
</template>

<style scoped>
.sheet-grip {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 50%;
  width: 88px;
  height: 22px;
  margin-left: -44px;
  padding: 0;
  border: 0;
  background: transparent;
  display: grid;
  place-items: start center;
  cursor: grab;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}
.sheet-grip > span {
  width: 36px;
  height: 5px;
  margin-top: 6px;
  border-radius: 3px;
  background: var(--text3);
  opacity: 0.45;
  transition:
    opacity 0.15s,
    width 0.2s var(--ease-soft, ease);
}
.sheet-grip > span.on,
.sheet-grip:active > span {
  opacity: 0.75;
  width: 42px;
}
.sheet-grip:focus-visible {
  outline: none;
}
.sheet-grip:focus-visible > span {
  opacity: 0.9;
  box-shadow: 0 0 0 2px var(--accent);
}
</style>
