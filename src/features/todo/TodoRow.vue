<script setup lang="ts">
/** One row of the todo list: a task, or a reminder occurrence shown inline. */
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import type { BubbleState } from '@/features/bubbles/types'
import { computed, ref } from 'vue'
import { device, haptic } from '@/interaction/device'

export interface SwipeAction {
  icon: string
  label: string
  /** CSS colour of the revealed background */
  color: string
  run: () => void
  /** slide the row away before running (delete) */
  away?: boolean
}

export interface TodoRowModel {
  key: string
  isTask: boolean
  title: string
  desc: string
  done: boolean
  time: string
  tags: { name: string; c: string }[]
  notes: string
  /** checklist progress, e.g. "2/5" ('' when the task has none) */
  checks?: string
  checksDone?: boolean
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
  /** swipe right (start) / left (end) actions */
  swipe?: { right?: SwipeAction; left?: SwipeAction }
  menu: (e: MouseEvent) => void
  bub?: () => void
}
const props = defineProps<{ r: TodoRowModel }>()

// ── touch: long-press to select, swipe right / left for the row's actions ──
const row = ref<HTMLElement | null>(null)
const dx = ref(0)
const settling = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let pid = -1
let sx = 0
let sy = 0
let axis: 'x' | 'y' | null = null
let armed = false
let swallow = false
let lastX = 0
let lastT = 0
let vx = 0
const EDGE = 24 // leave the screen edge to the system back swipe

const act = computed(() => (dx.value > 0 ? props.r.swipe?.right : dx.value < 0 ? props.r.swipe?.left : undefined))
const width = () => row.value?.offsetWidth || 320
const threshold = () => Math.min(140, width() * 0.35)
/** 0..1 how close to committing */
const progress = computed(() => Math.min(1, Math.abs(dx.value) / threshold()))

function down(e: PointerEvent) {
  swallow = false
  if (props.r.sel || e.button !== 0) return
  pid = e.pointerId
  sx = lastX = e.clientX
  sy = e.clientY
  lastT = e.timeStamp
  vx = 0
  axis = null
  armed = false
  clearTimeout(timer)
  if (props.r.hold)
    timer = setTimeout(() => {
      if (axis) return
      swallow = true
      props.r.hold?.()
    }, 420)
}
function move(e: PointerEvent) {
  if (e.pointerId !== pid) return
  const mx = e.clientX - sx
  const my = e.clientY - sy
  if (Math.hypot(mx, my) > 8) clearTimeout(timer)
  if (!axis) {
    if (Math.abs(my) > 8 && Math.abs(my) > Math.abs(mx)) axis = 'y'
    else if (Math.abs(mx) > 10 && e.pointerType !== 'mouse' && sx > EDGE && props.r.swipe && (props.r.swipe.left || props.r.swipe.right)) {
      axis = 'x'
      settling.value = false
      try {
        row.value?.setPointerCapture(e.pointerId)
      } catch {
        /* capture is best effort */
      }
    }
  }
  if (axis !== 'x') return
  const dt = Math.max(1, e.timeStamp - lastT)
  vx = 0.7 * vx + 0.3 * ((e.clientX - lastX) / dt)
  lastX = e.clientX
  lastT = e.timeStamp
  const raw = mx - Math.sign(mx) * 10
  const has = raw > 0 ? props.r.swipe?.right : props.r.swipe?.left
  // a side with no action only gives a little; past the threshold the row resists
  const t = threshold()
  const a = Math.abs(raw)
  const eased = !has ? a * 0.12 : a <= t ? a : t + (a - t) * 0.45
  dx.value = Math.sign(raw) * eased
  const now = !!has && a >= t
  if (now !== armed) {
    armed = now
    haptic(now ? 10 : 4)
  }
}
function release(e: PointerEvent, cancelled = false) {
  if (e.pointerId !== pid) return
  pid = -1
  clearTimeout(timer)
  if (axis !== 'x') return
  swallow = true
  const a = act.value
  const flick = Math.abs(vx) > 0.55 && Math.abs(dx.value) > 44 && Math.sign(vx) === Math.sign(dx.value)
  settling.value = !device.reducedMotion()
  if (!cancelled && a && (armed || flick)) {
    if (a.away) {
      dx.value = Math.sign(dx.value) * (width() + 40)
      setTimeout(() => {
        a.run()
        settling.value = false
        dx.value = 0
      }, settling.value ? 200 : 0)
      return
    }
    a.run()
  }
  dx.value = 0
}
const up = (e: PointerEvent) => release(e)
const cancelTouch = (e: PointerEvent) => release(e, true)
function click(e: MouseEvent) {
  if (swallow) {
    swallow = false
    return
  }
  props.r.open(e)
}
</script>

<template>
  <div class="swipe-wrap" :class="{ active: dx !== 0 }">
  <div v-if="act" aria-hidden="true" class="swipe-bg" :class="dx > 0 ? 'from-start' : 'from-end'" :style="{ background: act.color }">
    <span class="swipe-act" :style="{ transform: `scale(${(0.6 + 0.4 * progress).toFixed(3)})`, opacity: (0.35 + 0.65 * progress).toFixed(3) }">
      <span class="ms text-[22px]">{{ act.icon }}</span>
      <span class="text-[.72em] font-[650]">{{ act.label }}</span>
    </span>
  </div>
  <div
    ref="row"
    role="button"
    tabindex="0"
    class="todo-row flex cursor-pointer items-start gap-3 rounded-r2 py-2.5 pl-3 pr-2 transition-[background,opacity] duration-150 hover:bg-hover"
    :class="{ picked: r.sel === 'on', na: r.sel === 'na', moving: dx !== 0, settling }"
    :style="dx || settling ? { transform: `translate3d(${dx}px,0,0)` } : undefined"
    @transitionend="settling = false"
    :aria-pressed="r.sel === 'on' || r.sel === 'off' ? r.sel === 'on' : undefined"
    @click="click"
    @keydown.enter.self="r.open()"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="cancelTouch"
    @contextmenu="r.hold && $event.pointerType !== 'mouse' && $event.preventDefault()"
  >
    <!-- selection mode: a rounded-square checkbox (the round circle stays the "done" control) -->
    <span v-if="r.sel" aria-hidden="true" class="sel-box mt-px" :class="{ on: r.sel === 'on' }">
      <span v-if="r.sel === 'on'" class="ms text-[16px]" style="font-weight: 700">check</span>
    </span>
    <button
      v-else
      :aria-label="r.chk"
      class="relative mt-px grid h-[22px] w-[22px] flex-none cursor-pointer place-items-center rounded-full p-0 transition-[background-color,border-color] duration-theme"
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
        <span
          v-if="r.checks"
          :aria-label="'Checklist ' + r.checks"
          data-tip="Checklist"
          class="inline-flex items-center gap-[3px] tabular-nums"
          :style="{ color: r.checksDone ? 'var(--ok)' : undefined }"
          ><span class="ms text-[14px]">checklist</span>{{ r.checks }}</span
        >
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
  </div>
</template>

<style scoped>
.swipe-wrap {
  position: relative;
  border-radius: var(--r2);
}
.swipe-wrap.active {
  overflow: hidden;
}
.swipe-bg {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  border-radius: inherit;
  color: #fff;
  padding: 0 20px;
}
.swipe-bg.from-end {
  justify-content: flex-end;
}
.swipe-act {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  transition: transform 0.12s;
}
.todo-row {
  position: relative;
  touch-action: pan-y;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
.todo-row.moving,
.todo-row.settling {
  /* covers the revealed action while it slides */
  background: linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.todo-row.settling {
  transition: transform 0.42s var(--ease-spring, ease);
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
