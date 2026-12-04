<script setup lang="ts">
/**
 * Hand-off to Astra trading. Settings → Trading decides the destination
 * (tradeUrl) and whether it opens over the workspace (tradeSame) or in a new tab.
 */
import { computed } from 'vue'
import MiniDialog from './MiniDialog.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useTodo } from '@/features/todo/store'
import { useActions } from '@/features/actions'
import { fmtDate } from '@/lib/date'
import { useIntegrations } from './store'

const ui = useUi()
const settings = useSettings()
const todo = useTodo()
const st = useIntegrations()
const actions = useActions()

const url = computed(() => settings.s.tradeUrl || '/trading')
const items = computed(() => {
  const drafts = (ui.isOpen('newTask') ? 1 : 0) + (ui.isOpen('note') ? 1 : 0)
  return [
    { i: 'tab', l: 'Tab', v: { todo: 'Todo', calendar: 'Calendar', notes: 'Notes', timeline: 'Timeline' }[ui.tab] },
    { i: 'today', l: 'Selected date', v: fmtDate(ui.selDate) },
    { i: 'filter_list', l: 'Filters', v: (todo.filter === 'all' ? 'All tasks' : todo.filter) + (todo.tagFilter ? ' · #' + todo.tagFilter : '') + (todo.hideDone ? ' · completed hidden' : '') },
    { i: 'swap_vert', l: 'Scroll position', v: 'Kept' },
    { i: 'draft', l: 'Unsaved drafts', v: drafts ? drafts + ' kept' : 'None open' },
  ]
})

function go() {
  try {
    sessionStorage.setItem('astra:last-route', '/?tab=' + ui.tab)
  } catch {
    /* storage blocked */
  }
  ui.close('trade')
  if (settings.s.tradeSame) {
    st.trading = true
  } else {
    window.open(url.value, '_blank', 'noopener')
  }
}
function cfg() {
  ui.close('trade')
  actions.openSettings('trading')
}
</script>

<template>
  <MiniDialog name="trade" label="Open Astra trading">
    <div class="flex items-center gap-2.5">
      <span class="grid h-11 w-11 place-items-center rounded-[13px] bg-accent-soft text-accent"><span class="ms text-[24px]">candlestick_chart</span></span>
      <div class="flex flex-col">
        <span class="text-[1.05em] font-[680]">Open Astra trading</span>
        <code class="font-mono text-[.8em] text-text2">{{ url }}</code>
      </div>
    </div>
    <span class="text-[.82em] leading-normal text-text2">The destination isn’t final yet. It uses Astra’s existing sign-in, and this workspace keeps your place while you’re away:</span>
    <div class="flex flex-col rounded-r2 bg-fill">
      <div v-for="x in items" :key="x.i" class="flex items-center gap-2.5 border-b border-sep px-3 py-[9px] text-[.84em]">
        <span class="ms text-[17px] text-text3">{{ x.i }}</span>
        <span class="flex-1 text-text2">{{ x.l }}</span>
        <span class="font-[550]">{{ x.v }}</span>
      </div>
    </div>
    <div class="flex justify-between gap-2">
      <button class="cursor-pointer border-0 bg-transparent text-[.86em] text-accent" @click="cfg">Change destination</button>
      <div class="flex gap-2">
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-fill px-[18px] font-[550] text-text" @click="ui.close('trade')">Cancel</button>
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="go">Open</button>
      </div>
    </div>
  </MiniDialog>
</template>
