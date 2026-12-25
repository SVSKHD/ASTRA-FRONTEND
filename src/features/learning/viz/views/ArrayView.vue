<script setup lang="ts">
/** Array methods: the input cells (the one being visited is raised), the callback with what it returned, and the result building up. Cells and the result are clickable parts. */
import type { ArrayState } from '../arrayMethods'

defineProps<{ s: ArrayState; active: string[]; selected: string | null; method: string; cb: string }>()
const emit = defineEmits<{ select: [id: string] }>()
const show = (v: unknown) => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v))
</script>

<template>
  <div class="av">
    <button type="button" data-hotspot class="zone" :class="{ act: active.includes('input'), sel: selected === 'input' }" aria-label="Input array: show what it is" @click="emit('select', 'input')">
      <span class="h">values</span>
      <ol class="cells">
        <li v-for="(x, i) in s.input" :key="i" class="cell" :class="{ now: s.i === i, done: s.visited.includes(i) && s.i !== i, skip: s.stopped && !s.visited.includes(i) }">
          <b>{{ x }}</b><i>{{ i }}</i>
        </li>
      </ol>
    </button>
    <button type="button" data-hotspot class="zone cb" :class="{ act: active.includes('callback'), sel: selected === 'callback' }" aria-label="Callback: show what it is" @click="emit('select', 'callback')">
      <span class="h">.{{ method }}( callback )</span>
      <code>{{ cb }}</code>
      <span class="ret">{{ s.ret === null ? (s.result === null ? 'waiting for the next element' : 'finished') : `returned ${s.ret}` }}</span>
    </button>
    <button v-if="s.acc !== null" type="button" data-hotspot class="zone" :class="{ act: active.includes('acc'), sel: selected === 'acc' }" aria-label="Accumulator: show what it is" @click="emit('select', 'acc')">
      <span class="h">accumulator</span>
      <b class="big">{{ s.acc }}</b>
    </button>
    <button type="button" data-hotspot class="zone" :class="{ act: active.includes('output'), sel: selected === 'output' }" aria-label="Result: show what it is" @click="emit('select', 'output')">
      <span class="h">result</span>
      <ol v-if="['map', 'filter', 'flatMap'].includes(method)" class="cells">
        <TransitionGroup name="pop">
          <li v-for="(x, i) in s.output" :key="i" class="cell out"><b>{{ show(x) }}</b><i>{{ i }}</i></li>
        </TransitionGroup>
      </ol>
      <b v-if="s.result !== null && !['map', 'filter', 'flatMap'].includes(method)" class="big">{{ s.result }}</b>
      <span v-if="s.result !== null" class="ret">result = {{ s.result }}</span>
    </button>
  </div>
</template>

<style scoped>
.av {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px;
}
.zone {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 70%, transparent);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 200ms, box-shadow 200ms;
}
.zone.act {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 22%, transparent);
}
.zone.sel {
  outline: 2px dashed var(--accent);
  outline-offset: 2px;
}
.h {
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.76em;
  font-weight: 600;
  color: var(--text2);
}
.cells {
  display: flex;
  min-height: 52px;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cell {
  display: flex;
  min-width: 46px;
  flex-direction: column;
  align-items: center;
  padding: 6px 8px 4px;
  border-radius: 10px;
  background: var(--fill);
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms, opacity 220ms;
}
.cell b {
  font-variant-numeric: tabular-nums;
}
.cell i {
  font-size: 0.66em;
  font-style: normal;
  color: var(--text3);
}
.cell.now {
  background: var(--accent);
  color: var(--on-accent);
  transform: translateY(-4px);
}
.cell.now i {
  color: inherit;
}
.cell.done {
  opacity: 0.7;
}
.cell.skip {
  opacity: 0.35;
  text-decoration: line-through;
}
.cell.out {
  background: var(--accent-soft);
}
.cb code {
  font-size: 0.92em;
}
.ret {
  font-size: 0.78em;
  color: var(--text2);
}
.big {
  font-size: 1.4em;
  font-variant-numeric: tabular-nums;
}
.pop-enter-active {
  transition: opacity 220ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.pop-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .zone,
  .cell,
  .pop-enter-active {
    transition: none;
  }
}
</style>
