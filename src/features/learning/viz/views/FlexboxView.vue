<script setup lang="ts">
/** A real flex container (the browser lays it out) with its main and cross axes drawn over it. The container, the axes and the items are clickable parts. */
import { computed } from 'vue'
import { isColumn, type FlexSettings } from '../flexbox'

const props = defineProps<{ s: FlexSettings; active: string[]; selected: string | null }>()
const emit = defineEmits<{ select: [id: string] }>()
const col = computed(() => isColumn(props.s))
const rev = computed(() => props.s.direction.endsWith('reverse'))
const box = computed(() => ({
  display: 'flex',
  flexDirection: props.s.direction,
  justifyContent: props.s.justify,
  alignItems: props.s.align,
  flexWrap: props.s.wrap,
  gap: props.s.gap + 'px',
}))
// varied sizes so alignment and baseline are visible
const SIZES = [
  { w: 54, h: 40, f: 15 },
  { w: 44, h: 64, f: 22 },
  { w: 70, h: 32, f: 13 },
  { w: 50, h: 52, f: 18 },
  { w: 62, h: 44, f: 15 },
  { w: 40, h: 36, f: 14 },
  { w: 58, h: 58, f: 20 },
  { w: 48, h: 30, f: 13 },
]
const itemStyle = (i: number) => {
  const z = SIZES[i % SIZES.length]
  const stretch = props.s.align === 'stretch'
  return {
    width: col.value && stretch ? undefined : z.w + 'px',
    height: !col.value && stretch ? undefined : z.h + 'px',
    fontSize: z.f + 'px',
    flexGrow: i === 1 ? props.s.grow : 0,
  }
}
</script>

<template>
  <div class="fx">
    <div class="axes" aria-hidden="true">
      <span class="ax main" :class="[{ col, rev }, { act: active.includes('main') || selected === 'main' }]"><i>main axis</i></span>
      <span class="ax cross" :class="[{ col }, { act: active.includes('cross') || selected === 'cross' }]"><i>cross axis</i></span>
    </div>
    <div class="ctr" :class="{ sel: selected === 'container' }" :style="box" data-hotspot role="button" tabindex="0" aria-label="Flex container: show what it is" @click.self="emit('select', 'container')" @keydown.enter.self="emit('select', 'container')">
      <button v-for="i in s.items" :key="i" type="button" class="it" :class="{ g: i === 2 && s.grow > 0, sel: selected === 'items' }" :style="itemStyle(i - 1)" :aria-label="`Item ${i}: show what flex items are`" @click="emit('select', 'items')">{{ i }}</button>
    </div>
    <div class="legend">
      <button type="button" class="chip" :aria-pressed="selected === 'main'" @click="emit('select', 'main')">Main axis</button>
      <button type="button" class="chip" :aria-pressed="selected === 'cross'" @click="emit('select', 'cross')">Cross axis</button>
    </div>
  </div>
</template>

<style scoped>
.fx {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 26px 4px 4px 26px;
}
.ctr {
  min-height: 230px;
  padding: 10px;
  border: 2px dashed color-mix(in oklch, var(--accent) 55%, transparent);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 60%, transparent);
  transition: border-color 200ms;
  cursor: pointer;
}
.ctr.sel {
  border-color: var(--accent);
  border-style: solid;
}
.it {
  display: grid;
  min-width: 0;
  place-items: center;
  padding: 0 6px;
  border: 0;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--text);
  font-weight: 650;
  cursor: pointer;
  transition: all 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.it.g {
  background: color-mix(in oklch, var(--ok) 30%, var(--fill));
}
.it.sel {
  box-shadow: 0 0 0 2px var(--accent);
}
.axes {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.ax {
  position: absolute;
  display: flex;
  align-items: center;
  color: var(--text3);
  font-size: 11px;
  transition: color 200ms;
}
.ax.act {
  color: var(--accent);
  font-weight: 650;
}
.ax i {
  font-style: normal;
  white-space: nowrap;
}
/* the main axis along the top (row) or down the left (column); the cross axis the other way */
.ax.main {
  top: 4px;
  left: 26px;
  right: 8px;
  height: 18px;
  border-bottom: 2px solid currentColor;
}
.ax.main::after {
  content: '';
  position: absolute;
  right: -2px;
  bottom: -6px;
  border: 5px solid transparent;
  border-left: 8px solid currentColor;
}
.ax.main.rev::after {
  right: auto;
  left: -10px;
  border-left-color: transparent;
  border-right: 8px solid currentColor;
}
.ax.cross {
  top: 26px;
  left: 4px;
  bottom: 48px;
  width: 18px;
  border-right: 2px solid currentColor;
  writing-mode: vertical-rl;
  justify-content: flex-start;
}
.ax.cross::after {
  content: '';
  position: absolute;
  bottom: -2px;
  right: -6px;
  border: 5px solid transparent;
  border-top: 8px solid currentColor;
}
.ax.main.col {
  top: 26px;
  left: 4px;
  right: auto;
  bottom: 48px;
  width: 18px;
  height: auto;
  border-bottom: 0;
  border-right: 2px solid currentColor;
  writing-mode: vertical-rl;
}
.ax.main.col::after {
  right: -6px;
  bottom: -2px;
  border: 5px solid transparent;
  border-top: 8px solid currentColor;
}
.ax.main.col.rev::after {
  top: -10px;
  bottom: auto;
  border-top-color: transparent;
  border-bottom: 8px solid currentColor;
}
.ax.cross.col {
  top: 4px;
  left: 26px;
  right: 8px;
  bottom: auto;
  width: auto;
  height: 18px;
  border-right: 0;
  border-bottom: 2px solid currentColor;
  writing-mode: horizontal-tb;
}
.ax.cross.col::after {
  right: -2px;
  bottom: -6px;
  border: 5px solid transparent;
  border-left: 8px solid currentColor;
}
.legend {
  display: flex;
  gap: 6px;
}
@media (prefers-reduced-motion: reduce) {
  .it,
  .ctr,
  .ax {
    transition: none;
  }
}
</style>
