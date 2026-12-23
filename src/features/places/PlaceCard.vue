<script setup lang="ts">
/**
 * One saved place: photo, name, category, rating (only when the provider gave one) and its
 * marks (favourite, visited, pinned). Tap opens it; the ••• menu has the rest. In selection mode
 * the tap selects. `layout="row"` is the compact list form.
 */
import { computed } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import PlacePhoto from './PlacePhoto.vue'
import { CATEGORY_LABEL } from './labels'
import type { Place } from './types'
import { usePlaces } from './store'

const props = withDefaults(defineProps<{ p: Place; layout?: 'card' | 'row' | 'tile'; selectable?: boolean; selected?: boolean; sub?: string }>(), {
  layout: 'card',
  selectable: false,
  selected: false,
  sub: '',
})
const emit = defineEmits<{ open: [p: Place]; menu: [e: MouseEvent, p: Place]; select: [p: Place] }>()
const pl = usePlaces()
const src = computed(() => pl.photoUrl(props.p, 0, props.layout === 'row' ? 200 : 640))
const meta = computed(() => [CATEGORY_LABEL[props.p.category] ?? 'Place', props.p.rating != null ? `★ ${props.p.rating.toFixed(1)}` : ''].filter(Boolean).join(' · '))
function tap() {
  if (props.selectable) emit('select', props.p)
  else emit('open', props.p)
}
</script>

<template>
  <article class="pc" :class="[`l-${layout}`, { sel: selected }]">
    <button class="hit" type="button" :aria-label="selectable ? `${selected ? 'Deselect' : 'Select'} ${p.name}` : `Open ${p.name}`" :aria-pressed="selectable ? selected : undefined" @click="tap">
      <PlacePhoto :src="src" :alt="''" :category="p.category" :ratio="layout === 'row' ? '1 / 1' : layout === 'tile' ? '4 / 3' : '4 / 3'" />
      <span class="body">
        <span class="nm">{{ p.name }}</span>
        <span class="mt">{{ sub || meta }}</span>
      </span>
    </button>
    <span class="marks" aria-hidden="true">
      <span v-if="p.pinned" class="ms">push_pin</span>
      <span v-if="p.favorite" class="ms fav">favorite</span>
      <span v-if="p.visited" class="ms">where_to_vote</span>
    </span>
    <CheckBox v-if="selectable" class="ck" :model-value="selected" :label="`Select ${p.name}`" @update:model-value="emit('select', p)" />
    <button v-else class="more" type="button" :aria-label="`${p.name} options`" @click="emit('menu', $event, p)"><span class="ms text-[19px]">more_horiz</span></button>
  </article>
</template>

<style scoped>
.pc {
  position: relative;
  min-width: 0;
}
.l-card {
  width: clamp(168px, 44vw, 216px);
}
.l-tile {
  width: 100%;
}
.hit {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 8px;
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.l-card .hit :deep(.ph),
.l-tile .hit :deep(.ph) {
  border-radius: var(--r2);
}
.body {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
  padding: 0 2px;
}
.nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 650;
  font-size: 0.94em;
}
.mt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.78em;
  color: var(--text2);
}
.marks {
  position: absolute;
  left: 8px;
  top: 8px;
  display: flex;
  gap: 4px;
}
.marks .ms {
  display: grid;
  height: 24px;
  width: 24px;
  place-items: center;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.42);
  color: #fff;
  font-size: 15px;
}
.marks .fav {
  font-variation-settings: 'FILL' 1;
}
.more {
  position: absolute;
  right: 6px;
  top: 6px;
  display: grid;
  height: 30px;
  width: 30px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.38);
  color: #fff;
  cursor: pointer;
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
/* list row */
.l-row {
  width: 100%;
}
.l-row .hit {
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 8px 44px 8px 6px;
  border-radius: var(--r2);
}
.l-row .hit:hover {
  background: var(--hover);
}
.l-row .hit :deep(.ph) {
  width: 52px;
  flex: none;
  border-radius: 12px;
}
.l-row .marks {
  left: 10px;
  top: 10px;
  transform: scale(0.8);
  transform-origin: top left;
}
.l-row .marks .ms:not(.fav) {
  display: none;
}
.l-row .more {
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  color: var(--text2);
}
.l-row .more:hover {
  background: var(--hover);
}
.l-row .ck {
  top: 50%;
  transform: translateY(-50%);
}
</style>
