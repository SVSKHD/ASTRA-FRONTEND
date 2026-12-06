<script setup lang="ts">
/** "Apply changes to" / "Delete recurring reminder": this occurrence, this and following, or the whole series. */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { fmtDate } from '@/lib/date'
import { applyDelete, applyEdit, type ReminderData, type Scope } from './actions'

const props = defineProps<{ kind?: 'edit' | 'delete'; id?: string; occ?: string; data?: ReminderData }>()
const ui = useUi()
const sel = ref<Scope>('one')
const isEdit = computed(() => props.kind === 'edit')
const title = computed(() => (isEdit.value ? 'Apply changes to' : 'Delete recurring reminder'))
const opts = computed(() => {
  const o = props.occ ? fmtDate(props.occ) : ''
  return (
    [
      ['one', 'This occurrence only', o],
      ['future', 'This and following', o + ' onward'],
      ['all', 'All occurrences', 'The whole series'],
    ] as [Scope, string, string][]
  ).map(([k, l, sub]) => ({ k, l, sub, on: sel.value === k }))
})

function apply() {
  if (!props.id) return
  if (isEdit.value && props.data) applyEdit(props.id, sel.value, props.data, props.occ)
  else applyDelete(props.id, sel.value, props.occ)
  ui.close('scope')
  ui.close('remEdit')
}
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
</script>

<template>
  <div
    class="absolute inset-0 flex items-center justify-center bg-scrim p-5"
    :style="{ zIndex: ui.zOf('scope'), animation: 'fadeIn .2s' }"
    @click="onBackdrop"
  >
    <div
      role="alertdialog"
      aria-modal="true"
      :aria-label="title"
      class="glass-strong flex w-[min(380px,100%)] flex-col gap-1.5 rounded-r1 p-[18px]"
      style="animation: dlgIn 0.28s cubic-bezier(0.2, 0.9, 0.25, 1.2)"
    >
      <div class="mb-1.5 flex items-center gap-2">
        <span class="ms text-[20px] text-accent">repeat</span>
        <span class="font-[680]">{{ title }}</span>
      </div>
      <button
        v-for="o in opts"
        :key="o.k"
        class="flex cursor-pointer items-center gap-2.5 rounded-r3 border-0 p-2.5 text-left"
        :style="{ background: o.on ? 'var(--accent-soft)' : 'transparent' }"
        @click="sel = o.k"
      >
        <span class="ms text-[20px]" :style="{ color: o.on ? 'var(--accent)' : 'var(--text3)' }">{{
          o.on ? 'radio_button_checked' : 'radio_button_unchecked'
        }}</span>
        <span class="flex flex-col">
          <span class="text-[.92em] font-semibold">{{ o.l }}</span>
          <span class="text-[.78em] text-text3">{{ o.sub }}</span>
        </span>
      </button>
      <div class="mt-2 flex justify-end gap-2">
        <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550]" @click="ui.close('scope')">Cancel</button>
        <button
          class="h-[38px] cursor-pointer rounded-[19px] border-0 px-[18px] font-[650] text-white"
          :style="{ background: isEdit ? 'var(--accent)' : 'var(--bad)' }"
          @click="apply"
        >
          {{ isEdit ? 'Save' : 'Delete' }}
        </button>
      </div>
    </div>
  </div>
</template>
