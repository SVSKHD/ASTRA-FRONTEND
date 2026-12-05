<script setup lang="ts">
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useTodoSelect } from '@/features/todo/selection'
const ui = useUi()
const sel = useTodoSelect()
// sits above the todo selection bar while it is up
const bottom = computed(() => (ui.mobile ? 150 : 140) + (sel.active && ui.tab === 'todo' ? 72 : 0) + 'px')
</script>

<template>
  <div
    v-if="ui.toastState"
    role="status"
    class="glass-strong absolute left-1/2 z-[450] flex max-w-[92%] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-[22px] px-4 py-2.5 text-[.88em] font-medium"
    :style="{ bottom, animation: 'upIn .25s' }"
  >
    <span class="ms text-[18px] text-accent">{{ ui.toastState.icon }}</span>
    <span class="truncate">{{ ui.toastState.msg }}</span>
    <button
      v-if="ui.toastState.undo"
      class="ml-1 h-[26px] cursor-pointer rounded-[13px] border-0 bg-accent px-3 text-[.92em] font-[650] text-on-accent"
      @click="ui.toastState.undo"
    >
      Undo
    </button>
  </div>
</template>
