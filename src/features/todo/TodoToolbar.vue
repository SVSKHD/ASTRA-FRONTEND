<script setup lang="ts">
/** Week strip above the todo list: month (pick a date), previous/next week, the 7 days with open counts, today. */
import { computed, ref, watch } from 'vue'
import LiquidIndicator from '@/components/ui/LiquidIndicator.vue'
import { device, haptic } from '@/interaction/device'
import { SPRING_EASE } from '@/interaction/transitions'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { DOW, MON, TODAY, addDays, fmtDate, parseISO } from '@/lib/date'

const ui = useUi()
const theme = useTheme()
const settings = useSettings()
const ws = useWorkspace()
const act = useActions()

const days = computed(() => {
  const sd = ui.selDate
  const wsd = settings.s.weekStart
  const start = addDays(sd, -((parseISO(sd).getDay() - wsd + 7) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const ds = addDays(start, i)
    const dt = parseISO(ds)
    const n = ws.tasks.filter((t) => t.scheduled === ds)
    const open = n.filter((t) => !t.done).length
    const sel = ds === sd
    const td = ds === TODAY
    return {
      ds,
      dow: ui.mobile ? DOW[dt.getDay()].slice(0, 2) : DOW[dt.getDay()],
      num: dt.getDate(),
      cnt: n.length ? (open ? String(open) : '✓') : '',
      cntC: sel ? 'var(--on-accent)' : open ? 'var(--accent)' : 'var(--text3)',
      c: sel ? 'var(--on-accent)' : td ? 'var(--accent)' : 'var(--text)',
      dc: sel ? 'var(--on-accent)' : 'var(--text3)',
      ring: td && !sel ? 'inset 0 0 0 1.5px var(--accent)' : 'none',
      fw: sel || td ? 700 : 500,
      aria: fmtDate(ds) + (n.length ? `, ${open} open of ${n.length}` : ', nothing scheduled'),
    }
  })
})
const month = computed(() => {
  const d = parseISO(ui.selDate)
  return MON[d.getMonth()] + ' ' + d.getFullYear()
})
const step = (n: number) => ui.setDate(addDays(ui.selDate, n))
const pick = () => act.openDatePicker('todo')

// ── smooth week changes ──
// The strip is never rebuilt: within a week the selection pill glides (LiquidIndicator);
// a new week slides in from the side you moved toward, and swiping follows your finger.
const track = ref<HTMLElement | null>(null)
const weekStart = computed(() => days.value[0].ds)
const animOk = () => !!theme.motion && !device.reducedMotion() && !!track.value?.animate
let pendingDir = 0
watch(weekStart, (now, before) => {
  const t = track.value
  if (!t || !before || !animOk()) return
  const dir = pendingDir || (now > before ? 1 : -1)
  pendingDir = 0
  t.getAnimations().forEach((a) => a.cancel())
  t.animate(
    [
      { transform: `translate3d(${dir * 42}%,0,0)`, opacity: 0 },
      { opacity: 1, offset: 0.4 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: Math.round(520 * theme.motion), easing: SPRING_EASE },
  )
})

let pid = -1
let sx = 0
let sy = 0
let dx = 0
let axis: 'x' | 'y' | null = null
let vx = 0
let lt = 0
let lx = 0
/** a swipe ends with a click on whatever day is under the finger: ignore it */
let suppress = false
function down(e: PointerEvent) {
  if (e.pointerType === 'mouse' || e.button !== 0) return
  pid = e.pointerId
  sx = lx = e.clientX
  sy = e.clientY
  lt = e.timeStamp
  dx = 0
  vx = 0
  axis = null
}
function move(e: PointerEvent) {
  if (e.pointerId !== pid) return
  const mx = e.clientX - sx
  const my = e.clientY - sy
  if (!axis) {
    if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) axis = 'y'
    else if (Math.abs(mx) > 10) {
      axis = 'x'
      track.value?.getAnimations().forEach((a) => a.cancel())
    }
  }
  if (axis !== 'x' || !track.value) return
  vx = 0.7 * vx + 0.3 * ((e.clientX - lx) / Math.max(1, e.timeStamp - lt))
  lx = e.clientX
  lt = e.timeStamp
  dx = mx
  track.value.style.transform = `translate3d(${dx * 0.85}px,0,0)`
  track.value.style.opacity = String(1 - Math.min(0.45, Math.abs(dx) / 600))
}
function up(e: PointerEvent) {
  if (e.pointerId !== pid) return
  pid = -1
  const t = track.value
  if (axis !== 'x' || !t) return
  axis = null
  suppress = true
  setTimeout(() => (suppress = false), 0)
  const w = t.offsetWidth || 300
  const go = Math.abs(dx) > Math.min(70, w * 0.22) || (Math.abs(vx) > 0.45 && Math.abs(dx) > 24 && Math.sign(vx) === Math.sign(dx))
  const from = t.style.transform
  t.style.transform = ''
  t.style.opacity = ''
  if (!go) {
    if (animOk()) t.animate([{ transform: from }, { transform: 'none' }], { duration: 420, easing: SPRING_EASE })
    return
  }
  haptic(8)
  // finger moved left → the next week arrives from the right
  pendingDir = dx < 0 ? 1 : -1
  step(dx < 0 ? 7 : -7)
}
function clickCapture(e: MouseEvent) {
  if (!suppress) return
  suppress = false
  e.stopPropagation()
  e.preventDefault()
}
function cancel(e: PointerEvent) {
  if (e.pointerId !== pid) return
  dx = 0
  axis = null
  pid = -1
  if (track.value) {
    track.value.style.transform = ''
    track.value.style.opacity = ''
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <button
      v-if="!ui.mobile"
      data-tip="Pick a date"
      aria-label="Pick a date"
      class="min-w-[82px] flex-none cursor-pointer border-0 bg-transparent px-1.5 text-left text-[.92em] font-[650]"
      @click="pick"
    >
      {{ month }}
    </button>
    <button aria-label="Previous week" data-tip="Previous week" class="strip-btn" @click="step(-7)">
      <span class="ms text-[22px]">chevron_left</span>
    </button>
    <div class="week-viewport min-w-0 flex-1" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="cancel" @click.capture="clickCapture">
      <div ref="track" v-roving role="tablist" aria-label="Week" class="has-liquid relative grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1">
      <!-- one pill that glides to the selected day -->
      <LiquidIndicator variant="solid" />
      <button
        v-for="d in days"
        :key="d.ds"
        role="tab"
        :aria-selected="d.ds === ui.selDate"
        :aria-label="d.aria"
        class="day flex h-[54px] min-w-0 cursor-pointer flex-col items-center justify-center gap-px rounded-[14px] border-0 bg-transparent"
        :style="{ boxShadow: d.ring, color: d.c }"
        @click="ui.setDate(d.ds)"
      >
        <span class="text-[.66em] font-semibold" :style="{ color: d.dc }">{{ d.dow }}</span>
        <span class="text-[1.05em] leading-[1.15] tabular-nums" :style="{ fontWeight: d.fw }">{{ d.num }}</span>
        <span class="min-h-[11px] text-[.62em] font-bold" :style="{ color: d.cntC }">{{ d.cnt }}</span>
      </button>
      </div>
    </div>
    <button aria-label="Next week" data-tip="Next week" class="strip-btn" @click="step(7)">
      <span class="ms text-[22px]">chevron_right</span>
    </button>
    <!-- keeps its space when hidden, so tapping a day never reflows the week -->
    <button
      aria-label="Go to today"
      data-tip="Go to today"
      class="strip-btn today-btn"
      :class="{ off: ui.selDate === TODAY }"
      :tabindex="ui.selDate === TODAY ? -1 : 0"
      :aria-hidden="ui.selDate === TODAY || undefined"
      @click="ui.setDate(TODAY)"
    >
      <span class="ms text-[22px]">today</span>
    </button>
    <button v-if="ui.mobile" aria-label="Pick a date" data-tip="Pick a date" class="strip-btn" @click="pick">
      <span class="ms text-[22px]">calendar_month</span>
    </button>
  </div>
</template>

<style scoped>
.week-viewport {
  /* the week slides inside its own box; vertical scrolling stays native.
     Padding (cancelled by the negative margin) leaves room for the pill's glow. */
  overflow: hidden;
  touch-action: pan-y;
  padding: 6px 8px 18px;
  margin: -6px -8px -18px;
}
.today-btn {
  transition:
    opacity 0.25s,
    scale 0.35s var(--ease-spring, ease);
}
.today-btn.off {
  opacity: 0;
  scale: 0.6;
  pointer-events: none;
}
.day,
.day span {
  transition: color 0.25s;
}
.strip-btn {
  width: 30px;
  height: 44px;
  flex: none;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.strip-btn:hover {
  background: var(--hover);
}
</style>
