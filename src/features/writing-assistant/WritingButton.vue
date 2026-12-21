<script setup lang="ts">
/**
 * The assistant button: a small glass pill at the top-right corner of the field being edited
 * (only for registered editors, only while the writing assistant is on). Shows how many
 * suggestions are waiting and opens the manual actions: check now, review, and the rewrites.
 * Pressing it keeps the editor focused and remembers the selection, so a rewrite works on
 * exactly what was selected.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useUi, type MenuItem } from '@/stores/ui'
import { useActions } from '@/features/actions'
import { useWriting } from './engine'
import { REWRITES } from './labels'

const w = useWriting()
const ui = useUi()
const act = useActions()
const rect = ref<DOMRect | null>(null)
let target: string | null = null
let sel: { start: number; end: number } | null = null

const id = computed(() => w.focused)
// hidden where Aureon has no writing endpoint (Settings says why)
const show = computed(() => w.on && w.cfg.state !== 'unsupported' && !!id.value && !!rect.value)
const count = computed(() => (id.value ? w.counts[id.value] || 0 : 0))
const busy = computed(() => (id.value ? !!w.busy[id.value] : false))

let raf = 0
function measure() {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(() => (rect.value = id.value ? w.rectOf(id.value) : null))
}
watch(id, measure, { immediate: true })
addEventListener('scroll', measure, true)
addEventListener('resize', measure)
onBeforeUnmount(() => {
  removeEventListener('scroll', measure, true)
  removeEventListener('resize', measure)
  cancelAnimationFrame(raf)
})

const style = computed(() => {
  const r = rect.value
  if (!r) return {}
  return { left: Math.min(innerWidth - 40, r.right - 22) + 'px', top: Math.max(4, r.top - 13) + 'px' }
})

function remember() {
  target = id.value
  sel = target ? w.selectionOf(target) : null
}
function open(e: MouseEvent) {
  const t = target ?? id.value
  if (!t) return
  const ready = w.usable
  const items: MenuItem[] = []
  if (!ready) {
    items.push({ icon: 'info', label: w.cfg.state === 'checking' ? 'Connecting to Aureon…' : w.cfg.reason || 'Not available', disabled: true })
    items.push({ sep: true }, { icon: 'tune', label: 'Writing assistant settings', run: () => act.openSettings('ai') })
  } else {
    if (count.value) items.push({ icon: 'rate_review', label: `Review ${count.value} suggestion${count.value === 1 ? '' : 's'}`, run: () => openFirst(t) })
    items.push({ icon: 'spellcheck', label: 'Check spelling and grammar', run: () => w.checkNow(t) })
    items.push({ sep: true })
    for (const r of REWRITES) items.push({ icon: r.i, label: r.l + (sel ? ' · selection' : ''), run: () => void w.rewriteAt(t, r.k, sel) })
    items.push({ sep: true }, { icon: 'tune', label: 'Writing assistant settings', run: () => act.openSettings('ai') })
  }
  ui.openMenu(e, items)
}
function openFirst(t: string) {
  const s = w.firstSuggestion(t)
  if (s) w.openSuggestion(s, true)
}
</script>

<template>
  <button
    v-if="show"
    type="button"
    class="wa-fab glass-strong"
    :class="{ has: count > 0, busy }"
    :style="style"
    :aria-label="count ? `Writing assistant · ${count} suggestion${count === 1 ? '' : 's'}` : 'Writing assistant'"
    data-tip="Writing assistant"
    data-sheet-nodrag
    @mousedown.prevent="remember"
    @touchstart.passive="remember"
    @click="open"
  >
    <span class="ms text-[15px]" aria-hidden="true">{{ busy ? 'progress_activity' : 'spellcheck' }}</span>
    <span v-if="count" class="wa-n">{{ count }}</span>
  </button>
</template>

<style scoped>
.wa-fab {
  position: fixed;
  z-index: 1300;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 26px;
  min-width: 26px;
  padding: 0 6px;
  border: 0;
  border-radius: 13px;
  color: var(--text2);
  cursor: pointer;
  animation: fadeIn 0.15s;
}
.wa-fab.has {
  color: var(--accent);
}
.wa-fab.busy .ms {
  animation: wa-spin 0.9s linear infinite;
}
.wa-n {
  font-size: 0.72em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
@keyframes wa-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wa-fab.busy .ms {
    animation: none;
  }
}
</style>
