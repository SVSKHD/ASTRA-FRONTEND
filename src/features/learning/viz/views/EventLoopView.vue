<script setup lang="ts">
/** The event loop as five regions that can be clicked (call stack, Web APIs, microtasks, tasks, console) and the loop's phase. Items move with a short transition (none with reduced motion). */
import type { LoopState } from '../eventLoop'

defineProps<{ s: LoopState; active: string[]; selected: string | null }>()
const emit = defineEmits<{ select: [id: string] }>()
const PHASE: Record<LoopState['phase'], string> = { script: 'Running the script', microtasks: 'Draining microtasks', task: 'Running a task', timers: 'Timers finishing', done: 'Idle: nothing left' }
</script>

<template>
  <div class="el">
    <button type="button" data-hotspot class="box stack" :class="{ act: active.includes('stack'), sel: selected === 'stack' }" aria-label="Call stack: show what it is" @click="emit('select', 'stack')">
      <span class="h">Call stack</span>
      <TransitionGroup tag="ol" name="pop" class="col rev">
        <li v-for="f in s.stack" :key="f.id" class="item frame">{{ f.label }}</li>
      </TransitionGroup>
      <span v-if="!s.stack.length" class="none">empty</span>
    </button>
    <button type="button" data-hotspot class="box" :class="{ act: active.includes('webapis'), sel: selected === 'webapis' }" aria-label="Web APIs: show what they are" @click="emit('select', 'webapis')">
      <span class="h">Web APIs <span class="clock">{{ s.clock }} ms</span></span>
      <TransitionGroup tag="ol" name="pop" class="col">
        <li v-for="w in s.webapis" :key="w.id" class="item timer"><span class="ms text-[15px]">timer</span>{{ w.label }} <i>at {{ w.at }} ms</i></li>
      </TransitionGroup>
      <span v-if="!s.webapis.length" class="none">no timers</span>
    </button>
    <button type="button" data-hotspot class="box" :class="{ act: active.includes('micro'), sel: selected === 'micro' }" aria-label="Microtask queue: show what it is" @click="emit('select', 'micro')">
      <span class="h">Microtask queue</span>
      <TransitionGroup tag="ol" name="pop" class="row">
        <li v-for="m in s.micro" :key="m.id" class="item micro">{{ m.label }}</li>
      </TransitionGroup>
      <span v-if="!s.micro.length" class="none">empty</span>
    </button>
    <button type="button" data-hotspot class="box" :class="{ act: active.includes('tasks'), sel: selected === 'tasks' }" aria-label="Task queue: show what it is" @click="emit('select', 'tasks')">
      <span class="h">Task queue</span>
      <TransitionGroup tag="ol" name="pop" class="row">
        <li v-for="t in s.tasks" :key="t.id" class="item task">{{ t.label }}</li>
      </TransitionGroup>
      <span v-if="!s.tasks.length" class="none">empty</span>
    </button>
    <button type="button" data-hotspot class="box loop" :class="{ act: active.includes('loop'), sel: selected === 'loop' }" aria-label="Event loop: show what it is" @click="emit('select', 'loop')">
      <span class="h">Event loop</span>
      <span class="ph"><span class="ms text-[20px]" :class="{ spin: s.phase !== 'done' }">autorenew</span>{{ PHASE[s.phase] }}</span>
    </button>
    <button type="button" data-hotspot class="box console" :class="{ act: active.includes('console'), sel: selected === 'console' }" aria-label="Console: show what it is" @click="emit('select', 'console')">
      <span class="h">Console</span>
      <TransitionGroup tag="ol" name="pop" class="col out">
        <li v-for="(c, i) in s.console" :key="i">› {{ c }}</li>
      </TransitionGroup>
      <span v-if="!s.console.length" class="none">nothing printed yet</span>
    </button>
  </div>
</template>

<style scoped>
.el {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 4px;
}
.box {
  display: flex;
  min-height: 112px;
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
.box.act {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 22%, transparent);
}
.box.sel {
  outline: 2px dashed var(--accent);
  outline-offset: 2px;
}
.stack {
  grid-row: span 2;
}
.console {
  grid-column: span 2;
}
.h {
  display: flex;
  justify-content: space-between;
  font-size: 0.78em;
  font-weight: 650;
  color: var(--text2);
}
.clock {
  font-variant-numeric: tabular-nums;
  color: var(--text3);
}
.col,
.row {
  display: flex;
  margin: 0;
  padding: 0;
  gap: 6px;
  list-style: none;
}
.col {
  flex-direction: column;
}
.col.rev {
  flex-direction: column-reverse;
  margin-top: auto;
}
.row {
  flex-wrap: wrap;
}
.item {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
  border-radius: 8px;
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.74em;
  overflow-wrap: anywhere;
}
.item i {
  font-style: normal;
  color: var(--text3);
}
.frame {
  background: var(--accent-soft);
}
.timer {
  background: color-mix(in oklch, var(--warn) 18%, transparent);
}
.micro {
  background: color-mix(in oklch, var(--ok) 20%, transparent);
}
.task {
  background: color-mix(in oklch, var(--accent) 14%, var(--fill));
}
.out {
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.8em;
}
.none {
  font-size: 0.74em;
  color: var(--text3);
}
.ph {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.84em;
}
.spin {
  animation: spin 2.4s linear infinite;
}
.pop-enter-active,
.pop-leave-active {
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
  .box,
  .pop-enter-active,
  .pop-leave-active {
    transition: none;
  }
}
@media (max-width: 520px) {
  .el {
    grid-template-columns: minmax(0, 1fr);
  }
  .stack {
    grid-row: auto;
  }
  .console {
    grid-column: auto;
  }
}
</style>
