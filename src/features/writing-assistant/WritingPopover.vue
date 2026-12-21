<script setup lang="ts">
/**
 * The suggestion popover: what was written, the proposed change, why, and Accept / Dismiss.
 * Interactive and accessible (role=dialog, Enter accepts, Esc closes, focus moves in only when it
 * was opened from the keyboard). Its buttons keep the editor focused, so the phone keyboard and
 * the caret stay where they were. Opening or closing it never changes the text.
 * Positioned under the underlined words (above when there is no room), inside the visible
 * viewport (the phone keyboard and safe areas included), and follows scrolling.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useWriting } from './engine'
import { CATEGORY_LABEL } from './labels'

const w = useWriting()
const box = ref<HTMLElement | null>(null)
const acceptBtn = ref<HTMLButtonElement | null>(null)
const pos = ref({ left: 0, top: 0, above: false })

const s = computed(() => w.current)
const rewrite = computed(() => s.value?.category === 'rewrite')
const label = computed(() => (s.value ? CATEGORY_LABEL[s.value.category] : ''))

function place() {
  const r = w.pop.rect
  const el = box.value
  if (!r || !el) return
  const vv = globalThis.visualViewport
  const vw = vv?.width ?? innerWidth
  const vh = vv?.height ?? innerHeight
  const ox = vv?.offsetLeft ?? 0
  const oy = vv?.offsetTop ?? 0
  const W = el.offsetWidth
  const H = el.offsetHeight
  const gut = 12
  let left = Math.min(Math.max(ox + gut, r.left), ox + vw - W - gut)
  if (!Number.isFinite(left)) left = gut
  const below = r.bottom + 8
  const above = r.top - H - 8
  const fitsBelow = below + H <= oy + vh - gut
  const top = fitsBelow || above < oy + gut ? Math.min(below, oy + vh - H - gut) : above
  pos.value = { left, top: Math.max(oy + gut, top), above: !fitsBelow && above >= oy + gut }
}

watch(
  () => [w.pop.open, w.pop.id, w.pop.rect],
  async () => {
    if (!w.pop.open) return
    await nextTick()
    place()
    if (w.pop.focus) acceptBtn.value?.focus({ preventScroll: true })
  },
)

// follow scrolling, resizing and the phone keyboard
let raf = 0
const follow = () => {
  if (!w.pop.open || raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    w.reposition()
    place()
  })
}
const outside = (e: PointerEvent) => {
  if (!w.pop.open) return
  const t = e.target as Node
  if (box.value?.contains(t)) return
  const ed = w.pop.editor ? document.activeElement : null
  if (ed && ed.contains(t)) return // a tap in the editor is handled there (it may open another suggestion)
  w.closePopover()
}
watch(
  () => w.pop.open,
  (open) => {
    const vv = globalThis.visualViewport
    if (open) {
      addEventListener('scroll', follow, true)
      addEventListener('resize', follow)
      vv?.addEventListener('resize', follow)
      vv?.addEventListener('scroll', follow)
      addEventListener('pointerdown', outside, true)
    } else {
      removeEventListener('scroll', follow, true)
      removeEventListener('resize', follow)
      vv?.removeEventListener('resize', follow)
      vv?.removeEventListener('scroll', follow)
      removeEventListener('pointerdown', outside, true)
    }
  },
)
onBeforeUnmount(() => {
  removeEventListener('scroll', follow, true)
  removeEventListener('resize', follow)
  removeEventListener('pointerdown', outside, true)
  cancelAnimationFrame(raf)
})

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    w.closePopover()
  } else if (e.key === 'Enter' && s.value && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
    e.preventDefault()
    w.accept(s.value.id)
  }
}
</script>

<template>
  <Transition name="wa-pop">
    <div
      v-if="w.pop.open && s"
      ref="box"
      role="dialog"
      aria-modal="false"
      aria-labelledby="wa-pop-title"
      class="wa-pop glass-strong"
      :class="{ above: pos.above, wide: rewrite }"
      :style="{ left: pos.left + 'px', top: pos.top + 'px' }"
      data-sheet-nodrag
      data-wa-popover
      @keydown="onKey"
    >
      <div class="flex items-center gap-2">
        <span class="wa-chip" :class="'c-' + s.category">
          <span class="ms text-[15px]" aria-hidden="true">{{ rewrite ? 'auto_fix' : 'spellcheck' }}</span>
          <span id="wa-pop-title">{{ label }}</span>
        </span>
        <span class="flex-1" />
        <button type="button" class="wa-x" aria-label="Close" @mousedown.prevent @click="w.closePopover()"><span class="ms text-[18px]">close</span></button>
      </div>

      <div v-if="!rewrite" class="wa-change" aria-live="polite">
        <span class="wa-old"><span class="sr-only">Written: </span>{{ s.original }}</span>
        <span class="ms text-[17px] text-text3" aria-hidden="true">arrow_forward</span>
        <span class="wa-new"><span class="sr-only">Suggested: </span>{{ s.replacement }}</span>
      </div>
      <div v-else class="flex flex-col gap-1.5">
        <div class="wa-block old"><span class="wa-lbl">Yours</span>{{ s.original }}</div>
        <div class="wa-block new"><span class="wa-lbl">Suggested</span>{{ s.replacement }}</div>
      </div>
      <p v-if="s.explanation && s.explanation.toLowerCase() !== label.toLowerCase()" class="m-0 text-[.82em] leading-snug text-text2">{{ s.explanation }}</p>

      <div class="flex justify-end gap-2">
        <button type="button" class="wa-btn" @mousedown.prevent @click="w.dismiss(s.id)">{{ rewrite ? 'Keep mine' : 'Dismiss' }}</button>
        <button ref="acceptBtn" type="button" class="wa-btn primary" @mousedown.prevent @click="w.accept(s.id)">{{ rewrite ? 'Use this' : 'Accept' }}</button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.wa-pop {
  position: fixed;
  z-index: 1400;
  display: flex;
  width: min(320px, calc(100vw - 24px));
  flex-direction: column;
  gap: 10px;
  padding: 12px 12px 12px 14px;
  border-radius: var(--r2);
  color: var(--text);
  font-size: 15px;
  transform-origin: top left;
}
.wa-pop.wide {
  width: min(440px, calc(100vw - 24px));
}
.wa-pop.above {
  transform-origin: bottom left;
}
.wa-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px 0 7px;
  border-radius: 12px;
  background: var(--fill);
  color: var(--text2);
  font-size: 0.78em;
  font-weight: 650;
}
.wa-chip.c-spelling,
.wa-chip.c-capitalization {
  color: var(--bad);
}
.wa-chip.c-grammar,
.wa-chip.c-punctuation {
  color: var(--warn);
}
.wa-chip.c-clarity,
.wa-chip.c-style,
.wa-chip.c-rewrite {
  color: var(--accent);
}
.wa-x {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
}
.wa-change {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: 1.02em;
  overflow-wrap: anywhere;
}
.wa-old {
  color: var(--text3);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--bad) 70%, transparent);
}
.wa-new {
  padding: 1px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--ok) 14%, transparent);
  color: var(--text);
  font-weight: 650;
}
.wa-block {
  max-height: 140px;
  overflow-y: auto;
  padding: 7px 10px;
  border-radius: var(--r3);
  background: var(--fill);
  font-size: 0.92em;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.wa-block.old {
  color: var(--text2);
}
.wa-block.new {
  background: color-mix(in srgb, var(--ok) 11%, transparent);
}
.wa-lbl {
  display: block;
  margin-bottom: 2px;
  color: var(--text3);
  font-size: 0.78em;
  font-weight: 650;
}
.wa-btn {
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-size: 0.9em;
  font-weight: 600;
  cursor: pointer;
}
.wa-btn.primary {
  background: var(--accent);
  color: var(--on-accent, #fff);
}
.wa-btn:focus-visible,
.wa-x:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.wa-pop-enter-active {
  transition:
    opacity 0.16s ease-out,
    transform 0.22s cubic-bezier(0.2, 0.9, 0.25, 1.2);
}
.wa-pop-leave-active {
  transition: opacity 0.12s ease-in;
}
.wa-pop-enter-from {
  opacity: 0;
  transform: translateY(-4px) scale(0.96);
}
.wa-pop.above.wa-pop-enter-from {
  transform: translateY(4px) scale(0.96);
}
.wa-pop-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .wa-pop-enter-active,
  .wa-pop-leave-active {
    transition: opacity 0.1s;
  }
  .wa-pop-enter-from {
    transform: none;
  }
}
</style>
