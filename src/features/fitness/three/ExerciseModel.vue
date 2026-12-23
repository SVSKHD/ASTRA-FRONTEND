<script setup lang="ts">
/**
 * The figure and its movement: loads the shared figure (once per page) and this exercise's
 * clip, then keeps play / pause and speed in step with the viewer's state. Renders nothing.
 */
import { inject, watch } from 'vue'
import { VIEWER_3D } from './context'
import type { ManifestClip } from './registry'

const props = defineProps<{ clip: string; camera?: [number, number] }>()
const emit = defineEmits<{ loaded: [meta: ManifestClip] }>()
const v = inject(VIEWER_3D)!

watch(
  () => [v.engine.value, props.clip] as const,
  async ([e, clip]) => {
    if (!e) return
    try {
      const meta = await e.load(clip, props.camera)
      v.meta.value = meta
      emit('loaded', meta)
      if (v.playing.value) e.play()
    } catch (err) {
      v.fail(err)
    }
  },
  { immediate: true },
)
watch(
  () => [v.engine.value, v.playing.value] as const,
  ([e, on]) => (on ? e?.play() : e?.pause()),
)
watch(
  () => [v.engine.value, v.speed.value] as const,
  ([e, x]) => e?.setSpeed(x),
  { immediate: true },
)
</script>

<template>
  <span hidden />
</template>
