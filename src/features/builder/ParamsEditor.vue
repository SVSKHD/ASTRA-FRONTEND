<script setup lang="ts">
/**
 * Key/value editor for structured parameters. Values are read as JSON when they parse (42, true,
 * ["a","b"], {"k":1}); anything else is text. Enter in a value field adds a row below.
 */
import { nextTick, ref } from 'vue'
import type { ParamRow } from './format'

const props = withDefaults(defineProps<{ label?: string; disabled?: boolean; idPrefix: string }>(), { label: 'Parameters', disabled: false })
const rows = defineModel<ParamRow[]>({ required: true })
const root = ref<HTMLElement | null>(null)

async function add(after = rows.value.length - 1) {
  rows.value.splice(after + 1, 0, { key: '', value: '' })
  await nextTick()
  root.value?.querySelector<HTMLInputElement>(`[data-row="${after + 1}"] input`)?.focus()
}
function remove(i: number) {
  rows.value.splice(i, 1)
  if (!rows.value.length) rows.value.push({ key: '', value: '' })
}
const keyId = (i: number) => `${props.idPrefix}-k${i}`
const valId = (i: number) => `${props.idPrefix}-v${i}`
</script>

<template>
  <fieldset ref="root" class="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" :disabled="disabled">
    <legend class="label mb-1.5 p-0">{{ label }}</legend>
    <div v-for="(r, i) in rows" :key="i" class="flex min-w-0 items-center gap-1.5" :data-row="i">
      <label class="sr-only" :for="keyId(i)">Name of parameter {{ i + 1 }}</label>
      <input :id="keyId(i)" v-model="r.key" class="field !w-[38%] min-w-0 font-mono text-[.84em]" placeholder="name" autocomplete="off" spellcheck="false" />
      <label class="sr-only" :for="valId(i)">Value of parameter {{ i + 1 }}</label>
      <input :id="valId(i)" v-model="r.value" class="field min-w-0 flex-1 font-mono text-[.84em]" placeholder="value (text or JSON)" autocomplete="off" spellcheck="false" @keydown.enter.prevent="add(i)" />
      <button type="button" class="icon-btn flex-none" :aria-label="`Remove parameter ${r.key || i + 1}`" @click="remove(i)"><span class="ms text-[18px]">close</span></button>
    </div>
    <button type="button" class="chip self-start" @click="add()"><span class="ms text-[16px]">add</span>Add parameter</button>
    <span class="text-[.7em] text-text3">Values are read as JSON when they parse (42, true, ["a","b"]); otherwise as text.</span>
  </fieldset>
</template>
