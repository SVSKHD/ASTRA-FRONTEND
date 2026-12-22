<script setup lang="ts">
/**
 * Swipe a row sideways on touch to reveal and run an action (the todo rows' gesture, for any list).
 * `left` runs when the finger moves left, `right` when it moves right. Touch only (a mouse never
 * swipes); a start near the screen edge stays with the system back swipe; vertical moves scroll.
 * Past the threshold there is a haptic tick; a quick flick also commits. The click that ends a
 * swipe never reaches the row.
 *
 *   <SwipeRow :left="{ icon: 'archive', label: 'Archive', color: 'var(--accent)', run }" :right="…">
 *     <div>row</div>
 *   </SwipeRow>
 */
import { computed, ref } from 'vue'
import { device, haptic } from '@/interaction/device'

export interface SwipeAction {
  icon: string
  label: string
  color: string
  run: () => void
  /** slide the row out before running (it is leaving the list) */
  away?: boolean
}
const props = defineProps<{ left?: SwipeAction | null; right?: SwipeAction | null; disabled?: boolean }>()

const EDGE = 24
const row = ref<HTMLElement | null>(null)
const dx = ref(0)
const settling = ref(false)
let pid = -1
let sx = 0
let sy = 0
let lastX = 0
let lastT = 0
let vx = 0
let axis: 'x' | 'y' | null = null
let armed = false
let swallow = false

const act = computed(() => (dx.value > 0 ? props.right : dx.value < 0 ? props.left : null))
const width = () => row.value?.offsetWidth || 320
const threshold = () => Math.min(140, width() * 0.35)
const progress = computed(() => Math.min(1, Math.abs(dx.value) / threshold()))

function down(e: PointerEvent) {
  swallow = false
  if (props.disabled || e.pointerType === 'mouse' || e.button !== 0 || (!props.left && !props.right)) return
  pid = e.pointerId
  sx = lastX = e.clientX
  sy = e.clientY
  lastT = e.timeStamp
  vx = 0
  axis = null
  armed = false
}
function move(e: PointerEvent) {
  if (e.pointerId !== pid) return
  const mx = e.clientX - sx
  const my = e.clientY - sy
  if (!axis) {
    if (Math.abs(my) > 8 && Math.abs(my) > Math.abs(mx)) axis = 'y'
    else if (Math.abs(mx) > 10 && sx > EDGE && sx < window.innerWidth - EDGE) {
      axis = 'x'
      settling.value = false
      try {
        row.value?.setPointerCapture(e.pointerId)
      } catch {
        /* best effort */
      }
    }
  }
  if (axis !== 'x') return
  const dt = Math.max(1, e.timeStamp - lastT)
  vx = 0.7 * vx + 0.3 * ((e.clientX - lastX) / dt)
  lastX = e.clientX
  lastT = e.timeStamp
  const raw = mx - Math.sign(mx) * 10
  const has = raw > 0 ? props.right : props.left
  const t = threshold()
  const a = Math.abs(raw)
  // a side with no action gives only a little; past the threshold the row resists
  dx.value = Math.sign(raw) * (!has ? a * 0.12 : a <= t ? a : t + (a - t) * 0.45)
  const now = !!has && a >= t
  if (now !== armed) {
    armed = now
    haptic(now ? 10 : 4)
  }
}
function release(e: PointerEvent, cancelled = false) {
  if (e.pointerId !== pid) return
  pid = -1
  if (axis !== 'x') return
  swallow = true
  const a = act.value
  const flick = Math.abs(vx) > 0.55 && Math.abs(dx.value) > 44 && Math.sign(vx) === Math.sign(dx.value)
  settling.value = !device.reducedMotion()
  if (!cancelled && a && (armed || flick)) {
    if (a.away) {
      dx.value = Math.sign(dx.value) * (width() + 40)
      setTimeout(
        () => {
          a.run()
          settling.value = false
          dx.value = 0
        },
        settling.value ? 200 : 0,
      )
      return
    }
    a.run()
  }
  dx.value = 0
}
function clickCapture(e: MouseEvent) {
  if (!swallow) return
  swallow = false
  e.stopPropagation()
  e.preventDefault()
}
</script>

<template>
  <div class="sw-wrap" :class="{ active: dx !== 0 }" @click.capture="clickCapture">
    <div v-if="act" aria-hidden="true" class="sw-bg" :class="dx > 0 ? 'from-start' : 'from-end'" :style="{ background: act.color }">
      <span class="sw-act" :style="{ transform: `scale(${(0.6 + 0.4 * progress).toFixed(3)})`, opacity: (0.35 + 0.65 * progress).toFixed(3) }">
        <span class="ms text-[22px]">{{ act.icon }}</span>
        <span class="text-[.72em] font-[650]">{{ act.label }}</span>
      </span>
    </div>
    <div
      ref="row"
      class="sw-row"
      :class="{ moving: dx !== 0, settling }"
      :style="dx || settling ? { transform: `translate3d(${dx}px,0,0)` } : undefined"
      @transitionend="settling = false"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="release"
      @pointercancel="(e) => release(e, true)"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.sw-wrap {
  position: relative;
}
.sw-wrap.active {
  overflow: hidden;
}
.sw-bg {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  padding: 0 20px;
  color: #fff;
}
.sw-bg.from-end {
  justify-content: flex-end;
}
.sw-act {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  transition: transform 0.12s;
}
.sw-row {
  position: relative;
  touch-action: pan-y;
}
.sw-row.moving,
.sw-row.settling {
  /* covers the revealed action while it slides */
  background: linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.sw-row.settling {
  transition: transform 0.42s var(--ease-spring, ease);
}
@media (prefers-reduced-motion: reduce) {
  .sw-row.settling {
    transition: none;
  }
}
</style>
