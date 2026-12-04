<script setup lang="ts">
/**
 * One tooltip for the whole app: any element with data-tip="…" shows it on hover
 * (desktop widths only), placed below the element or above it near the bottom edge.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useUi } from '@/stores/ui'

const ui = useUi()
const tip = ref<{ t: string; x: number; y: number; above: boolean } | null>(null)
let cur: Element | null = null

function over(e: Event) {
  if (ui.width < 720) return
  const el = (e.target as Element)?.closest?.('[data-tip]') ?? null
  if (el === cur) return
  cur = el
  const root = ui.root
  if (!el || !root || ui.menu || !el.getAttribute('data-tip')) {
    tip.value = null
    return
  }
  const rr = root.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2 - rr.left
  const below = r.bottom - rr.top + 8
  const above = below > rr.height - 60
  tip.value = { t: el.getAttribute('data-tip')!, x: Math.max(40, Math.min(x, rr.width - 40)), y: above ? r.top - rr.top - 8 : below, above }
}
function out() {
  cur = null
  tip.value = null
}
onMounted(() => {
  ui.root?.addEventListener('mouseover', over)
  ui.root?.addEventListener('mouseleave', out)
  ui.root?.addEventListener('mousedown', out)
})
onBeforeUnmount(() => {
  ui.root?.removeEventListener('mouseover', over)
  ui.root?.removeEventListener('mouseleave', out)
  ui.root?.removeEventListener('mousedown', out)
})
</script>

<template>
  <div
    v-if="tip"
    class="pointer-events-none absolute z-[600] whitespace-nowrap rounded-lg px-[9px] py-[5px] text-[12px] font-medium text-white"
    :style="{ left: tip.x + 'px', top: tip.y + 'px', transform: tip.above ? 'translate(-50%,-100%)' : 'translateX(-50%)', background: 'rgba(20,22,28,.9)', animation: 'fadeIn .12s' }"
  >
    {{ tip.t }}
  </div>
</template>
