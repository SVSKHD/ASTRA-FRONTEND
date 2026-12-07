<script setup lang="ts">
/**
 * Standard dialog chrome: scrim, glass panel, header with title and close,
 * a scrolling body with edge fades, and an optional footer.
 * On phones (< 720px) it becomes a bottom sheet with a grip: drag down to close, up to expand
 * (see interaction/sheetDrag.ts). The header drags too.
 *
 * Sizes follow the prototype: S = min(440px), M = min(600px), L = min(1000px).
 * `tall` uses the fixed large height (min(720px)), otherwise height is auto up to min(780px).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUi, type DialogName } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import ScrollArea from './ScrollArea.vue'
import SheetGrip from './SheetGrip.vue'
import { useSheetDrag } from '@/interaction/sheetDrag'

const props = withDefaults(
  defineProps<{
    name: DialogName
    label: string
    title?: string
    subtitle?: string
    icon?: string
    size?: 'S' | 'M' | 'L'
    maxWidth?: string
    tall?: boolean
    /** set false to render your own body (no ScrollArea) */
    scroll?: boolean
    bodyClass?: string
    /** z-index offset above the stacking order (rarely needed) */
    zBoost?: number
  }>(),
  { size: 'M', tall: false, scroll: true, bodyClass: 'flex flex-col gap-4 px-4 pb-[18px] pt-3.5', zBoost: 0 },
)
const emit = defineEmits<{ close: [] }>()
const ui = useUi()
const theme = useTheme()

const width = computed(() => (ui.mobile ? '100%' : props.size === 'S' ? 'min(440px,100%)' : props.size === 'L' ? 'min(1000px,100%)' : 'min(600px,100%)'))
const height = computed(() => (props.tall ? (ui.mobile ? '94%' : 'min(720px,100%)') : undefined))
const maxHeight = computed(() => (ui.mobile ? '94%' : 'min(780px,100%)'))
const anim = computed(() => {
  const m = theme.motion
  if (!m) return 'none'
  return ui.mobile ? `sheetIn ${0.4 * m}s cubic-bezier(.2,.9,.25,1)` : `dlgIn ${(0.46 * m).toFixed(2)}s var(--ease-spring)`
})
function close() {
  emit('close')
  ui.close(props.name)
}
const panel = ref<HTMLElement | null>(null)
const drag = useSheetDrag({ panel, enabled: () => ui.mobile, expandable: () => !props.tall, onClose: close })
let unbind: (() => void) | undefined
onMounted(() => panel.value && (unbind = drag.bindContent(panel.value)))
onBeforeUnmount(() => unbind?.())
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
</script>

<template>
  <div
    class="absolute inset-0 flex justify-center bg-scrim"
    :style="{ zIndex: ui.zOf(name) + zBoost, alignItems: ui.mobile ? 'flex-end' : 'center', padding: ui.mobile ? '0' : '24px', animation: 'fadeIn .2s' }"
    @click="onBackdrop"
  >
    <div
      ref="panel"
      role="dialog"
      aria-modal="true"
      :aria-label="label"
      class="glass-strong relative flex flex-col overflow-hidden"
      :style="{ width, maxWidth, height, maxHeight, borderRadius: ui.mobile ? 'var(--r) var(--r) 0 0' : 'var(--r)', animation: anim }"
    >
      <SheetGrip v-if="ui.mobile" :drag="drag" :expandable="!tall" />
      <div data-sheet-head class="flex flex-none flex-col" :class="{ 'touch-none': ui.mobile }" v-on="ui.mobile ? drag.head : {}">
      <slot name="header" :close="close">
        <div class="flex flex-none items-center gap-3 border-b border-sep py-3.5 pl-[18px] pr-3">
          <span v-if="icon" class="ms text-[22px] text-accent">{{ icon }}</span>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-[1.08em] font-[680]">{{ title ?? label }}</span>
            <span v-if="subtitle" class="truncate text-[.76em] text-text2">{{ subtitle }}</span>
          </div>
          <slot name="actions" />
          <button aria-label="Close" data-tip="Close" class="close-btn" @click="close">
            <span class="ms text-[20px]">close</span>
          </button>
        </div>
      </slot>
      </div>
      <ScrollArea v-if="scroll" :content-class="bodyClass">
        <slot />
      </ScrollArea>
      <slot v-else />
      <div v-if="$slots.footer" class="flex flex-none flex-wrap items-center justify-between gap-2 border-t border-sep px-4 py-3">
        <slot name="footer" :close="close" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.close-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.close-btn:hover {
  background: var(--hover);
}
</style>
