<script setup lang="ts">
/**
 * The prototype's small centred confirm/form card (agF, ghDel, ghRen, ghNew,
 * reauth, kEdit, kDel, kImp, trade). Unlike GlassDialog it stays centred on
 * phones and has no header bar: the content is a flex column with a 12px gap.
 */
import { computed } from 'vue'
import { useUi, type DialogName } from '@/stores/ui'
import { useTheme } from '@/stores/theme'

const props = withDefaults(
  defineProps<{ name: DialogName; label: string; width?: number; pad?: number; role?: 'dialog' | 'alertdialog'; scroll?: boolean }>(),
  { width: 420, pad: 20, role: 'dialog', scroll: true },
)
const ui = useUi()
const theme = useTheme()
const anim = computed(() => (theme.motion ? `dlgIn ${0.28 * theme.motion}s cubic-bezier(.2,.9,.25,1.2)` : 'none'))
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
</script>

<template>
  <div
    class="absolute inset-0 flex items-center justify-center bg-scrim p-5"
    :style="{ zIndex: ui.zOf(name), animation: 'fadeIn .2s' }"
    @click="onBackdrop"
  >
    <div
      :role="props.role"
      aria-modal="true"
      :aria-label="label"
      class="glass-strong flex flex-col gap-3 rounded-r1 [scrollbar-width:none]"
      :class="scroll ? 'max-h-[calc(100%-40px)] overflow-y-auto' : ''"
      :style="{ width: `min(${width}px,100%)`, padding: pad + 'px', animation: anim }"
    >
      <slot />
    </div>
  </div>
</template>
