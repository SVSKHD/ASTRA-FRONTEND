<script setup lang="ts">
/**
 * The branch tree, drawn as a tree: the default branch is the trunk, every branch grows out of
 * the point where it split off, branches of branches grow off their limb. Commits since the
 * split are dots along the limb. On first show the trunk draws upwards, then each limb grows out
 * in turn and its leaf opens; after that limbs sway very slightly. Reduced motion (or the theme's
 * motion off) shows it still. Leaves are buttons: tap, click or keyboard selects a branch.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useTheme } from '@/stores/theme'
import { device } from '@/interaction/device'
import { layoutTree, type BranchNode } from './branchTree'

const props = defineProps<{ nodes: BranchNode[]; selected: string | null; pending: Record<string, unknown> }>()
const emit = defineEmits<{ select: [name: string] }>()
const theme = useTheme()

const box = ref<HTMLElement | null>(null)
const width = ref(360)
let ro: ResizeObserver | undefined
onMounted(() => {
  const m = () => (width.value = box.value?.clientWidth || width.value)
  m()
  if (typeof ResizeObserver !== 'undefined' && box.value) (ro = new ResizeObserver(m)).observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const L = computed(() => layoutTree(props.nodes, width.value))
const root = computed(() => props.nodes.find((n) => n.isDefault))
const byName = computed(() => new Map(props.nodes.map((n) => [n.name, n])))
const still = computed(() => !theme.motion || device.reducedMotion())
/** a new set of branches replays the growth */
const sig = computed(() => props.nodes.map((n) => n.name + (n.parent ?? '')).join('|') + '@' + L.value.w)

const col = (h: number) => (theme.dark ? `oklch(0.76 0.13 ${h})` : `oklch(0.6 0.14 ${h})`)
const short = (s: string) => (s.length > (width.value < 420 ? 16 : 24) ? s.slice(0, width.value < 420 ? 15 : 23) + '…' : s)
function counts(n: BranchNode | undefined) {
  if (!n || n.isDefault) return ''
  const a = n.ahead == null ? '' : n.aheadMore ? `${n.ahead}+ ahead` : `${n.ahead} ahead`
  const b = n.parent === root.value?.name && n.behind != null ? `${n.behind} behind` : ''
  return [a, b].filter(Boolean).join(' · ')
}
function key(e: KeyboardEvent, name: string) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    emit('select', name)
  }
}
const delay = (s: number) => (still.value ? undefined : { animationDelay: s + 's' })
</script>

<template>
  <div ref="box" class="bt" :class="{ still, picked: !!selected }" data-sheet-nodrag>
    <svg :key="sig" :viewBox="`0 0 ${L.w} ${L.h}`" :width="L.w" :height="L.h" role="group" aria-label="Branch tree" class="block max-w-full">
      <!-- ground -->
      <ellipse :cx="L.w / 2" :cy="L.h - 18" :rx="Math.min(110, L.w / 3)" ry="7" class="bt-ground" />

      <!-- trunk: the default branch -->
      <path :d="L.trunk.d" pathLength="1" class="bt-trunk grow" />
      <circle v-for="(p, i) in L.trunk.dots" :key="'t' + i" :cx="p.x" :cy="p.y" r="3.2" class="bt-tdot pop" :style="delay(0.5 + i * 0.06)" />

      <!-- limbs -->
      <g
        v-for="l in L.limbs"
        :key="l.name"
        class="bt-limb"
        :class="{ sel: selected === l.name, dim: !!selected && selected !== l.name, pend: !!pending[l.name] }"
        :style="{ '--c': col(l.hue), transformOrigin: `${l.from.x}px ${l.from.y}px`, animationDelay: still ? undefined : `${1.2 + l.order * 0.09}s, ${(l.order % 5) * -1.3}s` }"
      >
        <path :d="l.d" pathLength="1" class="bt-branch grow" :stroke-width="l.depth === 1 ? 4 : 3" :style="delay(0.55 + l.order * 0.09)" />
        <circle v-for="(p, i) in l.dots" :key="i" :cx="p.x" :cy="p.y" r="2.6" class="bt-dot pop" :style="delay(0.8 + l.order * 0.09 + i * 0.04)" />
        <g
          role="button"
          tabindex="0"
          :aria-label="`${l.name}${byName.get(l.name)?.protected ? ', protected' : ''}${pending[l.name] ? ', delete waiting for approval' : ''}. ${counts(byName.get(l.name))}`"
          :aria-pressed="selected === l.name"
          class="bt-leaf"
          @click="emit('select', l.name)"
          @keydown="key($event, l.name)"
        >
          <path :d="l.d" class="bt-hit" />
          <circle :cx="l.tip.x" :cy="l.tip.y" r="18" class="bt-hit" />
          <circle :cx="l.tip.x" :cy="l.tip.y" :r="selected === l.name ? 8.5 : 7" class="bt-tip pop" :style="delay(0.95 + l.order * 0.09)" />
          <text v-if="byName.get(l.name)?.protected" :x="l.tip.x" :y="l.tip.y + 3.6" class="bt-lock pop" text-anchor="middle" :style="delay(0.95 + l.order * 0.09)">lock</text>
          <text :x="l.label.x" :y="l.label.y" :text-anchor="l.anchor" class="bt-name pop" :style="delay(1 + l.order * 0.09)">{{ short(l.name) }}</text>
          <text :x="l.label.x" :y="l.label.y + 14" :text-anchor="l.anchor" class="bt-sub pop" :style="delay(1.05 + l.order * 0.09)">
            {{ pending[l.name] ? 'Waiting for approval' : counts(byName.get(l.name)) }}
          </text>
        </g>
      </g>

      <!-- crown: the default branch head -->
      <g
        v-if="root"
        role="button"
        tabindex="0"
        :aria-label="`${root.name}, default branch`"
        :aria-pressed="selected === root.name"
        class="bt-leaf bt-crown"
        :class="{ sel: selected === root.name, dim: !!selected && selected !== root.name }"
        @click="emit('select', root.name)"
        @keydown="key($event, root.name)"
      >
        <circle :cx="L.trunk.to.x" :cy="L.trunk.to.y" r="10" class="bt-head pop" :style="delay(0.45)" />
        <text :x="L.trunk.to.x" :y="L.trunk.to.y - 20" text-anchor="middle" class="bt-name pop" :style="delay(0.5)">{{ short(root.name) }}</text>
        <text :x="L.trunk.to.x" :y="L.trunk.to.y - 36" text-anchor="middle" class="bt-sub pop" :style="delay(0.5)">default</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.bt {
  display: flex;
  justify-content: center;
  width: 100%;
  overflow: hidden;
}
.bt-ground {
  fill: var(--fill);
}
.bt-trunk {
  fill: none;
  stroke: var(--accent);
  stroke-width: 7;
  stroke-linecap: round;
}
.bt-tdot {
  fill: var(--glass-strong, var(--bg));
  stroke: var(--accent);
  stroke-width: 2;
}
.bt-head {
  fill: var(--accent);
  stroke: var(--glass-strong, var(--bg));
  stroke-width: 3;
}
.bt-branch {
  fill: none;
  stroke: var(--c);
  stroke-linecap: round;
}
.bt-dot {
  fill: var(--c);
}
.bt-tip {
  fill: var(--c);
  stroke: var(--glass-strong, var(--bg));
  stroke-width: 2.5;
  transition: r 0.2s;
}
.bt-lock {
  font-family: 'Material Symbols Rounded';
  font-size: 9px;
  fill: var(--glass-strong, #fff);
  pointer-events: none;
}
.bt-name {
  fill: var(--text);
  font-size: 12.5px;
  font-weight: 650;
}
.bt-sub {
  fill: var(--text3);
  font-size: 10.5px;
  font-weight: 550;
}
.bt-hit {
  fill: transparent;
  stroke: transparent;
  stroke-width: 18;
}
.bt-leaf {
  cursor: pointer;
  outline: none;
}
.bt-leaf:focus-visible .bt-tip,
.bt-crown:focus-visible .bt-head {
  stroke: var(--accent);
  stroke-width: 3;
}
.bt-limb,
.bt-crown {
  transition: opacity 0.25s;
}
.bt-limb.dim,
.bt-crown.dim {
  opacity: 0.32;
}
.bt-limb.sel .bt-branch {
  stroke-width: 5.5;
}
.bt-limb.pend .bt-branch {
  stroke-dasharray: 0.03 0.025;
  stroke-dashoffset: 0;
  animation: none;
}
.bt-limb.pend .bt-tip {
  fill: var(--warn);
}
.bt-limb.pend .bt-sub {
  fill: var(--warn);
}

/* growth: paths draw out (pathLength=1), leaves and dots open */
.grow {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: bt-grow 0.75s cubic-bezier(0.3, 0.8, 0.3, 1) forwards;
}
.pop {
  transform-box: fill-box;
  transform-origin: center;
  opacity: 0;
  animation: bt-pop 0.38s cubic-bezier(0.2, 0.9, 0.25, 1.35) forwards;
}
.bt-trunk.grow {
  animation-duration: 0.6s;
}
/* a light sway once grown (from where each limb leaves its parent) */
.bt-limb {
  transform-box: view-box;
  animation:
    bt-in 0.01s linear both,
    bt-sway 7s ease-in-out infinite alternate;
}
@keyframes bt-grow {
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes bt-pop {
  from {
    opacity: 0;
    transform: scale(0.2);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes bt-in {
  from {
    opacity: 1;
  }
}
@keyframes bt-sway {
  from {
    transform: rotate(-0.7deg);
  }
  to {
    transform: rotate(0.7deg);
  }
}
.still .grow {
  stroke-dasharray: none;
  stroke-dashoffset: 0;
  animation: none;
}
.still .pop {
  opacity: 1;
  animation: none;
}
.still .bt-limb {
  animation: none;
}
@media (prefers-reduced-motion: reduce) {
  .grow {
    stroke-dasharray: none;
    stroke-dashoffset: 0;
    animation: none;
  }
  .pop {
    opacity: 1;
    animation: none;
  }
  .bt-limb {
    animation: none;
  }
}
</style>
