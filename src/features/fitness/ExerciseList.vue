<script setup lang="ts">
/**
 * A page of exercises (40 at a time, "Show more" for the next): name, muscles, equipment, level,
 * favourite. Rows are plain buttons; nothing animates while scrolling.
 */
import { computed, ref, watch } from 'vue'
import { EQUIPMENT_LABEL, LEVEL_LABEL, MUSCLE_LABEL, type CatalogueItem } from './catalogue'
import type { Equipment, Muscle } from './types'

const props = withDefaults(defineProps<{ items: CatalogueItem[]; favorites?: Set<string>; pageSize?: number; action?: string; selected?: string[] }>(), {
  favorites: () => new Set<string>(),
  pageSize: 40,
  action: '',
  selected: () => [],
})
const emit = defineEmits<{ open: [CatalogueItem]; favorite: [CatalogueItem] }>()
const shown = ref(props.pageSize)
watch(
  () => props.items,
  () => (shown.value = props.pageSize),
)
const page = computed(() => props.items.slice(0, shown.value))
const muscles = (x: CatalogueItem) => x.primary.map((m) => MUSCLE_LABEL[m as Muscle] ?? m).join(', ')
</script>

<template>
  <div class="flex flex-col">
    <p v-if="!items.length" class="m-0 px-4 py-10 text-center text-[.9em] text-text3">No exercises match. Try fewer filters.</p>
    <ul v-else class="m-0 flex list-none flex-col p-0" aria-label="Exercises">
      <li v-for="x in page" :key="x.ref" class="row">
        <button class="open" :aria-label="(action ? action + ' ' : '') + x.name" @click="emit('open', x)">
          <span class="ic" :class="{ on: selected.includes(x.ref) }"><span class="ms text-[19px]">{{ selected.includes(x.ref) ? 'check' : x.custom ? 'edit_note' : x.category === 'stretching' ? 'self_improvement' : x.category === 'cardio' ? 'directions_run' : 'fitness_center' }}</span></span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate font-[550]">{{ x.name }}</span>
            <span class="truncate text-[.78em] text-text2">{{ muscles(x) }} · {{ EQUIPMENT_LABEL[x.equipment as Equipment] ?? x.equipment }} · {{ LEVEL_LABEL[x.level] ?? x.level }}{{ x.custom ? ' · yours' : '' }}</span>
          </span>
        </button>
        <button class="icon-btn flex-none" :aria-label="favorites.has(x.ref) ? `Remove ${x.name} from favorites` : `Add ${x.name} to favorites`" :aria-pressed="favorites.has(x.ref)" @click="emit('favorite', x)">
          <span class="ms text-[20px]" :class="favorites.has(x.ref) ? 'ms-fill text-accent' : 'text-text3'">star</span>
        </button>
      </li>
    </ul>
    <button v-if="items.length > shown" class="chip mx-auto my-3" @click="shown += pageSize">Show more · {{ items.length - shown }} left</button>
  </div>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--sep);
}
.open {
  display: flex;
  min-width: 0;
  min-height: 56px;
  flex: 1;
  align-items: center;
  gap: 12px;
  padding: 6px 4px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.open:hover {
  background: var(--hover);
  border-radius: 10px;
}
.ic {
  display: grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: var(--fill);
  color: var(--text2);
}
.ic.on {
  background: var(--accent);
  color: var(--on-accent);
}
</style>
