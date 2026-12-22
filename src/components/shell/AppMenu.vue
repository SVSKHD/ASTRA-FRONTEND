<script setup lang="ts">
import { useUi } from '@/stores/ui'
const ui = useUi()
function run(it: { disabled?: boolean; run?: () => void }) {
  if (it.disabled) return
  ui.closeMenu()
  it.run?.()
}
</script>

<template>
  <template v-if="ui.menu">
    <div class="absolute inset-0 z-[500]" @click.prevent="ui.closeMenu" @contextmenu.prevent="ui.closeMenu" />
    <div
      role="menu"
      class="glass-strong absolute z-[501] w-[240px] overflow-y-auto rounded-r2 p-1.5 [scrollbar-width:none]"
      :style="{ left: ui.menu.x + 'px', top: ui.menu.y + 'px', maxHeight: 'calc(100% - 16px)', animation: 'menuIn .16s ease-out', transformOrigin: 'top left' }"
    >
      <template v-for="(m, i) in ui.menu.items" :key="i">
        <div v-if="m.sep" class="mx-2 my-1 h-px bg-sep" />
        <div v-else-if="m.head" role="presentation" class="truncate px-2.5 pb-1 pt-2 text-[.74em] font-semibold text-text3">{{ m.head }}</div>
        <button
          v-else
          role="menuitem"
          :disabled="m.disabled"
          class="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-2.5 py-2 text-left text-[.92em] hover:bg-hover"
          :style="{ color: m.danger ? 'var(--bad)' : 'var(--text)', opacity: m.disabled ? 0.4 : 1 }"
          @click.stop="run(m)"
        >
          <span class="ms text-[19px]" :style="{ color: m.danger ? 'var(--bad)' : 'var(--text2)' }">{{ m.icon }}</span>
          <span class="flex-1 truncate">{{ m.label }}</span>
          <span v-if="m.hint" class="text-[.78em] text-text3">{{ m.hint }}</span>
          <span v-if="m.check" class="ms text-[18px] text-accent">check</span>
        </button>
      </template>
    </div>
  </template>
</template>
