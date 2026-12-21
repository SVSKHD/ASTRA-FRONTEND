<script setup lang="ts">
/**
 * A task's checklist: tick items off, edit them in place, remove them, add new ones.
 * v-model is the list; every change emits a new array (the task store saves it).
 * Keyboard: Enter in the add field adds and stays there for the next item; Enter in an item
 * adds a new one below it; Backspace in an empty item removes it.
 */
import { computed, nextTick, ref } from 'vue'
import { uid } from '@/lib/util'
import { haptic } from '@/interaction/device'
import type { TaskCheck } from '@/types'

const props = defineProps<{ modelValue: TaskCheck[]; /** writing assistant id prefix (explicit opt-in) */ writing?: string }>()
const emit = defineEmits<{ 'update:modelValue': [v: TaskCheck[]] }>()

const items = computed(() => props.modelValue || [])
const done = computed(() => items.value.filter((x) => x.d).length)
const pct = computed(() => (items.value.length ? Math.round((done.value / items.value.length) * 100) : 0))
const draft = ref('')
const root = ref<HTMLElement | null>(null)
const addEl = ref<HTMLInputElement | null>(null)

const set = (v: TaskCheck[]) => emit('update:modelValue', v)
function toggle(id: string) {
  haptic()
  set(items.value.map((x) => (x.id === id ? { ...x, d: !x.d } : x)))
}
function edit(id: string, t: string) {
  set(items.value.map((x) => (x.id === id ? { ...x, t } : x)))
}
function remove(id: string, focusPrev = false) {
  const i = items.value.findIndex((x) => x.id === id)
  set(items.value.filter((x) => x.id !== id))
  if (focusPrev) void focusAt(Math.max(0, i - 1))
}
async function focusAt(i: number) {
  await nextTick()
  const els = root.value?.querySelectorAll<HTMLInputElement>('input[data-ck]')
  const el = els?.[i]
  if (el) {
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  } else addEl.value?.focus()
}
function add() {
  const t = draft.value.trim()
  if (!t) return
  set([...items.value, { id: uid('c'), t, d: false }])
  draft.value = ''
}
function onAddKey(e: KeyboardEvent) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  e.stopPropagation() // never creates the task from here
  add()
}
function onItemKey(e: KeyboardEvent, x: TaskCheck, i: number) {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const v = items.value.slice()
    v.splice(i + 1, 0, { id: uid('c'), t: '', d: false })
    set(v)
    void focusAt(i + 1)
  } else if (e.key === 'Backspace' && !x.t) {
    e.preventDefault()
    remove(x.id, true)
  }
}
/** an item left empty is dropped when you move on */
function onItemBlur(x: TaskCheck) {
  if (!x.t.trim()) set(items.value.filter((y) => y.id !== x.id))
}
</script>

<template>
  <div ref="root" class="flex flex-col gap-1.5">
    <div class="flex items-center gap-2">
      <span class="text-[.9em] font-semibold">Checklist</span>
      <span v-if="items.length" class="text-[.8em] tabular-nums text-text3">{{ done }}/{{ items.length }}</span>
      <span class="flex-1" />
    </div>
    <div v-if="items.length" class="ck-bar" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100" aria-label="Checklist progress">
      <span :style="{ transform: `scaleX(${pct / 100})` }" />
    </div>
    <ul class="m-0 flex list-none flex-col p-0">
      <li v-for="(x, i) in items" :key="x.id" class="ck-row">
        <button
          type="button"
          class="ck-box"
          :class="{ on: x.d }"
          role="checkbox"
          :aria-checked="x.d"
          :aria-label="(x.d ? 'Mark not done: ' : 'Mark done: ') + (x.t || 'item')"
          @click="toggle(x.id)"
        >
          <span v-if="x.d" class="ms text-[15px]">check</span>
        </button>
        <input
          data-ck
          :value="x.t"
          :aria-label="'Checklist item ' + (i + 1)"
          v-writing="writing ? { id: `${writing}:${x.id}` } : null"
          enterkeyhint="next"
          autocomplete="off"
          class="ck-text"
          :class="{ done: x.d }"
          @input="edit(x.id, ($event.target as HTMLInputElement).value)"
          @keydown="onItemKey($event, x, i)"
          @blur="onItemBlur(x)"
        />
        <button type="button" class="ck-del" :aria-label="'Remove ' + (x.t || 'item')" @click="remove(x.id)">
          <span class="ms text-[16px]">close</span>
        </button>
      </li>
      <li class="ck-row">
        <span class="ck-box add" aria-hidden="true"><span class="ms text-[16px]">add</span></span>
        <input
          ref="addEl"
          v-model="draft"
          aria-label="Add a checklist item"
          placeholder="Add an item"
          enterkeyhint="enter"
          autocomplete="off"
          class="ck-text"
          @keydown="onAddKey"
          @blur="add"
        />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ck-bar {
  height: 3px;
  border-radius: 3px;
  background: var(--fill);
  overflow: hidden;
}
.ck-bar > span {
  display: block;
  height: 100%;
  background: var(--accent);
  transform-origin: left;
  transition: transform 0.35s var(--ease-soft, ease);
}
.ck-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  border-bottom: 1px solid var(--sep);
}
.ck-row:last-child {
  border-bottom: 0;
}
.ck-box {
  width: 20px;
  height: 20px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1.5px solid var(--text3);
  border-radius: 6px;
  background: transparent;
  color: var(--on-accent, #fff);
  cursor: pointer;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}
.ck-box.on {
  border-color: var(--accent);
  background: var(--accent);
}
.ck-box.add {
  border: 0;
  color: var(--text3);
  cursor: default;
}
.ck-text {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0;
  border: 0;
  background: transparent;
}
.ck-text.done {
  color: var(--text3);
  text-decoration: line-through;
}
.ck-del {
  width: 28px;
  height: 28px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
  opacity: 0.7;
}
@media (hover: hover) {
  .ck-del {
    opacity: 0;
  }
  .ck-row:hover .ck-del,
  .ck-del:focus-visible {
    opacity: 1;
  }
}
@media (pointer: coarse) {
  .ck-text {
    font-size: 16px;
  }
}
</style>
