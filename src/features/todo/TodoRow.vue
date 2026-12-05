<script setup lang="ts">
/** One row of the todo list: a task, or a reminder occurrence shown inline. */
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import type { BubbleState } from '@/features/bubbles/types'

export interface TodoRowModel {
  key: string
  isTask: boolean
  title: string
  desc: string
  done: boolean
  time: string
  tags: { name: string; c: string }[]
  notes: string
  rem: { icon: string; label: string } | null
  rolled: boolean
  rolledL: string
  stat: string
  statC: string
  strike: string
  tc: string
  ring: string
  fill: string
  /** reminder bell inside the circle */
  bell: string
  /** small repeat badge on the circle */
  recB: boolean
  chk: string
  bubState?: BubbleState
  bubDot?: boolean
  bubL?: string
  toggle: () => void
  /** gets the click so ⌘/Ctrl/Shift-click can select */
  open: (e?: MouseEvent) => void
  /** selection mode: 'on' / 'off' = selectable row, 'na' = not selectable (reminders) */
  sel?: 'on' | 'off' | 'na' | null
  /** long-press (touch): enter selection mode with this row */
  hold?: () => void
  menu: (e: MouseEvent) => void
  bub?: () => void
}
const props = defineProps<{ r: TodoRowModel }>()

// long-press: 420 ms without moving more than 8 px; the click that follows is swallowed
let timer: ReturnType<typeof setTimeout> | undefined
let sx = 0
let sy = 0
let held = false
function down(e: PointerEvent) {
  held = false
  if (!props.r.hold || props.r.sel || e.button !== 0) return
  sx = e.clientX
  sy = e.clientY
  clearTimeout(timer)
  timer = setTimeout(() => {
    held = true
    props.r.hold?.()
  }, 420)
}
function move(e: PointerEvent) {
  if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) cancel()
}
function cancel() {
  clearTimeout(timer)
  timer = undefined
}
function click(e: MouseEvent) {
  if (held) {
    held = false
    return
  }
  props.r.open(e)
}
</script>

<template>
  <div
    role="button"
    tabindex="0"
    class="todo-row flex cursor-pointer items-start gap-3 rounded-r2 py-2.5 pl-3 pr-2 transition-[background,opacity] duration-150 hover:bg-hover"
    :class="{ picked: r.sel === 'on', na: r.sel === 'na' }"
    :aria-pressed="r.sel === 'on' || r.sel === 'off' ? r.sel === 'on' : undefined"
    @click="click"
    @keydown.enter.self="r.open()"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="cancel"
    @pointercancel="cancel"
    @pointerleave="cancel"
    @contextmenu="r.hold && $event.pointerType !== 'mouse' && $event.preventDefault()"
  >
    <!-- selection mode: a rounded-square checkbox (the round circle stays the "done" control) -->
    <span v-if="r.sel" aria-hidden="true" class="sel-box mt-px" :class="{ on: r.sel === 'on' }">
      <span v-if="r.sel === 'on'" class="ms text-[16px]" style="font-weight: 700">check</span>
    </span>
    <button
      v-else
      :aria-label="r.chk"
      class="relative mt-px grid h-[22px] w-[22px] flex-none cursor-pointer place-items-center rounded-full p-0 transition-all duration-theme hover:scale-[1.08]"
      :style="{ border: `1.6px solid ${r.ring}`, background: r.fill }"
      @click.stop="r.toggle()"
    >
      <span v-if="r.done" class="ms text-[15px] text-on-accent" style="font-weight: 700; animation: pop 0.35s cubic-bezier(0.3, 1.5, 0.5, 1)">check</span>
      <span v-if="r.bell" class="ms ms-fill text-[15px] text-accent">{{ r.bell }}</span>
      <span
        v-if="r.recB"
        aria-hidden="true"
        class="absolute -bottom-[5px] -right-1.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-glass-strong"
        style="box-shadow: 0 0 0 1px var(--sep)"
      >
        <span class="ms text-[10px] text-accent" style="font-weight: 600">repeat</span>
      </span>
    </button>
    <div class="flex min-w-0 flex-1 flex-col gap-[3px]">
      <span
        class="truncate font-[520] transition-[color] duration-theme"
        :style="{ color: r.tc, textDecoration: r.strike, textDecorationColor: 'var(--text3)' }"
        >{{ r.title }}</span
      >
      <span v-if="r.desc" class="truncate text-[.84em] text-text3">{{ r.desc }}</span>
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[.78em] text-text2">
        <span v-if="r.time" class="tabular-nums">{{ r.time }}</span>
        <span v-for="tg in r.tags" :key="tg.name" class="inline-flex items-center gap-1">
          <span class="h-[7px] w-[7px] rounded-full" :style="{ background: tg.c }" />{{ tg.name }}
        </span>
        <span v-if="r.notes" aria-label="Attached notes" data-tip="Attached notes" class="inline-flex items-center gap-[3px] text-accent">
          <span class="ms text-[14px]">description</span>{{ r.notes }}
        </span>
        <span v-if="r.rem" class="inline-flex items-center gap-[3px]"><span class="ms text-[14px]">{{ r.rem.icon }}</span>{{ r.rem.label }}</span>
        <span v-if="r.rolled" :aria-label="r.rolledL" :data-tip="r.rolledL" class="inline-flex text-warn"><span class="ms text-[14px]">calendar_clock</span></span>
        <span v-if="r.stat" class="font-semibold" :style="{ color: r.statC }">{{ r.stat }}</span>
      </div>
    </div>
    <button
      v-if="r.isTask"
      :style="{ visibility: r.sel ? 'hidden' : undefined }"
      :aria-label="r.bubL"
      :data-tip="r.bubL"
      class="relative grid h-[30px] w-[34px] flex-none cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent p-0 hover:bg-hover"
      @click.stop="r.bub?.()"
    >
      <BubblesMascot :size="22" :state="r.bubState || 'idle'" still />
      <span
        v-if="r.bubDot"
        class="absolute right-[3px] top-0.5 h-2 w-2 rounded-full bg-accent"
        style="box-shadow: 0 0 0 1.5px var(--glass-strong); animation: pop 0.4s"
      />
    </button>
    <button aria-label="Task options" data-tip="Options" class="row-more" :style="{ visibility: r.sel ? 'hidden' : undefined }" @click.stop="r.menu($event)">
      <span class="ms text-[20px]">more_horiz</span>
    </button>
  </div>
</template>

<style scoped>
.todo-row {
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
.todo-row.picked {
  background: color-mix(in oklch, var(--accent) 14%, transparent);
}
.todo-row.na {
  opacity: 0.42;
  pointer-events: none;
}
.sel-box {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex: none;
  border-radius: 7px;
  border: 1.6px solid var(--text3);
  color: var(--on-accent);
  transition:
    background 0.18s,
    border-color 0.18s,
    transform 0.4s var(--ease-spring, ease);
  animation: sel-in 0.32s var(--ease-spring, ease) both;
}
.sel-box.on {
  background: var(--accent);
  border-color: var(--accent);
  transform: scale(1.06);
}
@keyframes sel-in {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}
.row-more {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text3);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.row-more:hover {
  background: var(--hover);
  color: var(--text);
}
</style>
