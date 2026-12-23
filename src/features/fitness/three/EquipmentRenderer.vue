<script setup lang="ts">
/**
 * The exercise's equipment (bar, dumbbells, bench, cable station…): fetched only for this
 * exercise, shared across viewers, attached to the figure where the clip holds it. Shows what
 * it is as a short caption.
 */
import { computed, inject, ref, watch } from 'vue'
import { VIEWER_3D } from './context'

const props = defineProps<{ clip: string }>()
const v = inject(VIEWER_3D)!
const models = ref<string[]>([])
const LABEL: Record<string, string> = {
  barbell: 'Barbell', dumbbell: 'Dumbbells', bench: 'Flat bench', pullup_bar: 'Pull-up bar', cable_handle: 'Straight bar',
  cable: '', cable_stack: 'Cable station', step: 'Step block',
}
const caption = computed(() => [...new Set(models.value.map((m) => LABEL[m] ?? m).filter(Boolean))].join(' · '))

watch(
  () => [v.engine.value, v.meta.value, props.clip] as const,
  async ([e, meta, clip]) => {
    if (!e || !meta) return
    try {
      models.value = await e.loadEquipment(clip)
    } catch (err) {
      v.fail(err)
    }
  },
  { immediate: true },
)
</script>

<template>
  <span v-if="caption" class="eq"><span class="ms text-[15px]">fitness_center</span>{{ caption }}</span>
</template>

<style scoped>
.eq {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text3);
  font-size: 0.74em;
}
</style>
