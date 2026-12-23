<script setup lang="ts">
/**
 * A horizontal row of cards that scrolls sideways with snap points: a native scroller (touch
 * swipes, trackpads and the scrollbar keep working), Previous / Next buttons on pointer devices,
 * ← → between cards from the keyboard, and Home / End. Vertical swipes stay with the page;
 * the row is `data-sheet-nodrag`, so a sideways swipe inside a bottom sheet never drags the sheet.
 * Put each card in the default slot; give it `data-snap` (a class is not needed).
 *
 *   <Carousel label="Saved places" :count="list.length">
 *     <PlaceCard v-for="p in list" :key="p.id" data-snap :p="p" />
 *   </Carousel>
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ label: string; count?: number; gap?: number; snap?: 'start' | 'center'; buttons?: boolean }>(), {
  count: 0,
  gap: 12,
  snap: 'start',
  buttons: true,
})
const emit = defineEmits<{ index: [i: number] }>()
const el = ref<HTMLElement | null>(null)
const atStart = ref(true)
const atEnd = ref(true)

const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const cards = () => (el.value ? [...el.value.children].filter((c) => (c as HTMLElement).dataset.snap !== undefined) as HTMLElement[] : [])

let raf = 0
function measure() {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(() => {
    const s = el.value
    if (!s) return
    atStart.value = s.scrollLeft <= 2
    atEnd.value = s.scrollLeft + s.clientWidth >= s.scrollWidth - 2
    // the card nearest the start (or the centre) is the current one
    const list = cards()
    if (!list.length) return
    const ref0 = props.snap === 'center' ? s.scrollLeft + s.clientWidth / 2 : s.scrollLeft
    let best = 0
    let dist = Infinity
    list.forEach((c, i) => {
      const x = props.snap === 'center' ? c.offsetLeft + c.offsetWidth / 2 : c.offsetLeft
      const d = Math.abs(x - ref0)
      if (d < dist) (dist = d), (best = i)
    })
    emit('index', best)
  })
}
/** scroll by about one screen of cards */
function page(dir: 1 | -1) {
  const s = el.value
  if (!s) return
  s.scrollBy({ left: dir * Math.max(s.clientWidth * 0.85, 200), behavior: reduce() ? 'auto' : 'smooth' })
}
/** bring card i into view (used by keyboard and by parents, e.g. a gallery's dots) */
function go(i: number) {
  const list = cards()
  const c = list[Math.max(0, Math.min(i, list.length - 1))]
  c?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'nearest', inline: props.snap === 'center' ? 'center' : 'start' })
}
function onKey(e: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  const list = cards()
  const cur = list.findIndex((c) => c.contains(document.activeElement))
  if (cur < 0) return
  e.preventDefault()
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : cur + (e.key === 'ArrowRight' ? 1 : -1)
  const t = list[Math.max(0, Math.min(n, list.length - 1))]
  const f = (t.matches('a,button,[tabindex]') ? t : t.querySelector<HTMLElement>('a,button,[tabindex]:not([tabindex="-1"])')) as HTMLElement | null
  f?.focus({ preventScroll: true })
  go(list.indexOf(t))
}

let ro: ResizeObserver | null = null
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && el.value) {
    ro = new ResizeObserver(measure)
    ro.observe(el.value)
  }
})
onBeforeUnmount(() => {
  ro?.disconnect()
  cancelAnimationFrame(raf)
})
watch(() => props.count, () => nextTick(measure))
defineExpose({ go, page })
</script>

<template>
  <div class="car relative" role="group" :aria-label="label" aria-roledescription="carousel">
    <div
      ref="el"
      class="car-row"
      :class="snap === 'center' ? 'snap-c' : 'snap-s'"
      :style="{ gap: gap + 'px' }"
      data-sheet-nodrag
      @scroll.passive="measure"
      @keydown="onKey"
    >
      <slot />
    </div>
    <template v-if="buttons">
      <button v-show="!atStart" class="nav l" type="button" tabindex="-1" :aria-label="`Previous in ${label}`" @click="page(-1)"><span class="ms text-[20px]">chevron_left</span></button>
      <button v-show="!atEnd" class="nav r" type="button" tabindex="-1" :aria-label="`Next in ${label}`" @click="page(1)"><span class="ms text-[20px]">chevron_right</span></button>
    </template>
  </div>
</template>

<style scoped>
.car-row {
  position: relative; /* cards' offsetLeft is measured from the row */
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 2px;
  scrollbar-width: none;
  /* sideways swipes scroll the row; vertical ones still scroll the page */
  touch-action: pan-x pan-y;
  padding: 2px 2px 6px;
  -webkit-overflow-scrolling: touch;
}
.car-row::-webkit-scrollbar {
  display: none;
}
.snap-s > :deep([data-snap]) {
  scroll-snap-align: start;
  flex: none;
}
.snap-c > :deep([data-snap]) {
  scroll-snap-align: center;
  flex: none;
}
.nav {
  position: absolute;
  top: calc(50% - 20px);
  display: grid;
  height: 36px;
  width: 36px;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: var(--glass-strong, var(--card));
  color: var(--text);
  box-shadow: 0 4px 16px color-mix(in oklch, black 22%, transparent);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.18s;
}
.car:hover .nav,
.nav:focus-visible {
  opacity: 1;
}
.nav.l {
  left: -6px;
}
.nav.r {
  right: -6px;
}
/* touch screens swipe; no hover buttons there */
@media (hover: none) {
  .nav {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .nav {
    transition: none;
  }
}
</style>
