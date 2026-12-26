<script setup lang="ts">
/**
 * The bento grid of sections. Cards keep their identity as they move: dragging a card by its
 * grip reorders live and the others slide into place (FLIP via TransitionGroup); the order is
 * saved on drop. Keyboard users move cards with their menu (Move earlier / later).
 */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import ProfileCard from './ProfileCard.vue'
import { orderSections } from './mutations'
import { useProfile } from './store'

const store = useProfile()
const order = ref<string[] | null>(null)
const dragId = ref<string | null>(null)
const sections = computed(() => {
  const all = store.shown?.sections ?? []
  if (!order.value) return all
  const by = new Map(all.map((s) => [s.id, s]))
  return order.value.map((id) => by.get(id)!).filter(Boolean)
})
const grid = ref<HTMLElement | null>(null)
const ui = useUi()
const SPAN = { s: 1, m: 2, l: 3, w: 4 } as const
/**
 * Row packing without holes: each card asks for a width (its size); when the next card doesn't
 * fit in what is left of a row, the row's last card widens to fill it. Same breakpoints as the CSS.
 */
const spans = computed(() => {
  const cols = ui.width >= 1024 ? 4 : ui.width >= 640 ? 2 : 1
  const out: Record<string, number> = {}
  let left = cols
  let prev: string | null = null
  for (const s of sections.value) {
    const want = Math.min(SPAN[s.size], cols)
    if (want > left && prev) {
      out[prev] += left
      left = cols
    }
    out[s.id] = want
    left -= want
    prev = s.id
    if (left === 0) {
      left = cols
      prev = null
    }
  }
  if (prev && left < cols) out[prev] += left
  return out
})

function grab(id: string, e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  // listen on the window: reordering moves the grip's node, which would drop pointer capture
  dragId.value = id
  order.value = sections.value.map((s) => s.id)
  const scroller = grid.value?.closest<HTMLElement>('[data-pf-scroll]') ?? null
  let px = e.clientX
  let py = e.clientY
  let raf = 0
  let lastHit = 0
  let heldSince = 0
  function hit() {
    const cards = [...(grid.value?.querySelectorAll<HTMLElement>('[data-card]') ?? [])]
    const over = cards.find((c) => {
      const r = c.getBoundingClientRect()
      return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom
    })
    const target = over?.dataset.card
    if (!target || target === id || !order.value) return
    const o = order.value.filter((x) => x !== id)
    o.splice(order.value.indexOf(target), 0, id)
    order.value = o
  }
  // while held near the top or bottom edge, the page scrolls so any card can be reached
  function tick(now: number) {
    if (scroller) {
      const r = scroller.getBoundingClientRect()
      const edge = 72
      const up = py < r.top + edge ? (r.top + edge - py) / edge : 0
      const down = py > r.bottom - edge ? (py - (r.bottom - edge)) / edge : 0
      if (up || down) {
        heldSince ||= now
        // starts gently, speeds up the longer it is held (long pages)
        const speed = Math.min(64, 14 + ((now - heldSince) / 1000) * 30)
        scroller.scrollTop += (down - up) * speed
      } else heldSince = 0
    }
    if (now - lastHit > 60) {
      lastHit = now
      hit()
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  const move = (ev: PointerEvent) => {
    px = ev.clientX
    py = ev.clientY
  }
  const up = () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    const final = order.value
    const before = (store.doc?.sections ?? []).map((s) => s.id)
    dragId.value = null
    if (final && final.join() !== before.join()) void store.commit((d) => orderSections(d, final)).then(() => (order.value = null))
    else order.value = null
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
</script>

<template>
  <div ref="grid" class="pf-grid">
    <TransitionGroup name="pf-card" tag="div" class="pf-grid-inner">
      <ProfileCard
        v-for="(s, i) in sections"
        :key="s.id"
        :section="s"
        :index="i"
        :count="sections.length"
        :dragging="dragId === s.id"
        :style="{ gridColumn: `span ${spans[s.id] ?? 1}` }"
        @grab="(e) => grab(s.id, e)"
      />
    </TransitionGroup>
  </div>
</template>
