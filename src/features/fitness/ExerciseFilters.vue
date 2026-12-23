<script setup lang="ts">
/** Search and filters for the exercise catalogue (Library and the exercise picker share it). */
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { EQUIPMENT_LABEL, FACETS, LEVEL_LABEL, MUSCLE_LABEL, type Filters } from './catalogue'
import { EQUIPMENT, MUSCLES, type Equipment, type Muscle } from './types'

const props = defineProps<{ modelValue: Filters; count: number; compact?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [Filters] }>()
const ui = useUi()
const set = (p: Partial<Filters>) => emit('update:modelValue', { ...props.modelValue, ...p })
const muscleOptions = [{ value: '', label: 'All muscles', icon: 'accessibility_new' }, ...MUSCLES.map((m) => ({ value: m, label: MUSCLE_LABEL[m as Muscle] }))]
const levelOptions = [{ value: '', label: 'Any level' }, ...(['beginner', 'intermediate', 'expert'] as const).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))]
function equipmentMenu(e: MouseEvent) {
  const cur = props.modelValue.equipment
  ui.openMenu(e, [
    { icon: 'select_all', label: 'Any equipment', check: !cur.length, run: () => set({ equipment: [] }) },
    { sep: true },
    ...EQUIPMENT.map((q) => ({
      label: EQUIPMENT_LABEL[q as Equipment],
      check: cur.includes(q),
      run: () => set({ equipment: cur.includes(q) ? cur.filter((x) => x !== q) : [...cur, q] }),
    })),
  ])
}
const active = () => !!(props.modelValue.q || props.modelValue.muscle || props.modelValue.equipment.length || props.modelValue.facet || props.modelValue.level || props.modelValue.favorites)
</script>

<template>
  <div class="flex flex-col gap-2">
    <label class="flex h-10 flex-none items-center gap-2 rounded-xl bg-fill px-3">
      <span class="ms text-[19px] text-text3">search</span>
      <input
        :value="modelValue.q"
        type="search"
        autocomplete="off"
        data-1p-ignore
        data-lpignore="true"
        data-form-type="other"
        aria-label="Search exercises"
        placeholder="Search exercises, muscles or equipment"
        class="min-w-0 flex-1 border-0 bg-transparent"
        @input="set({ q: ($event.target as HTMLInputElement).value })"
      />
      <span class="whitespace-nowrap text-[.76em] text-text3" aria-live="polite">{{ count }} {{ count === 1 ? 'exercise' : 'exercises' }}</span>
    </label>
    <div class="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="group" aria-label="Type">
      <button v-for="f in FACETS" :key="f.k" class="chip flex-none" :aria-pressed="modelValue.facet === f.k" @click="set({ facet: modelValue.facet === f.k ? '' : f.k })">
        <span class="ms text-[15px]">{{ f.i }}</span>{{ f.l }}
      </button>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <MenuSelect :model-value="modelValue.muscle" variant="chip" label="Muscle" :options="muscleOptions" @update:model-value="(v) => set({ muscle: v })" />
      <button class="chip" aria-haspopup="menu" :aria-label="`Equipment: ${modelValue.equipment.length ? modelValue.equipment.map((q) => EQUIPMENT_LABEL[q as Equipment]).join(', ') : 'any'}`" @click="equipmentMenu">
        <span class="ms text-[15px]">fitness_center</span>{{ modelValue.equipment.length ? (modelValue.equipment.length === 1 ? EQUIPMENT_LABEL[modelValue.equipment[0] as Equipment] : modelValue.equipment.length + ' kinds') : 'Any equipment' }}<span class="ms text-[16px] text-text3">expand_more</span>
      </button>
      <MenuSelect :model-value="modelValue.level" variant="chip" label="Level" :options="levelOptions" @update:model-value="(v) => set({ level: v as Filters['level'] })" />
      <button class="chip" :aria-pressed="modelValue.favorites" @click="set({ favorites: !modelValue.favorites })"><span class="ms text-[15px]" :class="{ 'ms-fill': modelValue.favorites }">star</span>Favorites</button>
      <button v-if="active()" class="chip" @click="emit('update:modelValue', { q: '', muscle: '', equipment: [], facet: '', level: '', favorites: false })"><span class="ms text-[15px]">close</span>Clear</button>
    </div>
  </div>
</template>

<style scoped>
.chip[aria-pressed='true'] {
  background: var(--accent-soft);
  color: var(--accent);
}
@media (pointer: coarse) {
  input {
    font-size: 16px;
  }
}
</style>
