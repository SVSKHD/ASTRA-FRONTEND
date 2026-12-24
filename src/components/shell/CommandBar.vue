<script setup lang="ts">
/**
 * Bottom command bar. Typing plain text adds a task to the selected day
 * ("Call Ravi tomorrow 4pm #aquakart"); "/" opens the command list.
 * Press "/" anywhere to focus it.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { COMMANDS } from '@/data/seed'
import { fmtTime, relDate } from '@/lib/date'
import { parseQuickAdd } from '@/lib/quickAdd'

const ui = useUi()
const act = useActions()
const v = ref('')
const ci = ref(0)
const focused = ref(false)
const input = ref<HTMLInputElement | null>(null)

const slash = computed(() => v.value.startsWith('/'))
const tok = computed(() => (slash.value ? v.value.split(' ')[0].toLowerCase() : ''))
const arg = computed(() => (slash.value ? v.value.slice(tok.value.length).trim() : ''))
const hasSpace = computed(() => slash.value && v.value.includes(' '))
const items = computed(() =>
  slash.value ? COMMANDS.filter((c) => (hasSpace.value ? c.c === tok.value : c.c.startsWith(tok.value))) : ui.mobile && !v.value ? COMMANDS : [],
)
const sel = computed(() => Math.min(ci.value, Math.max(0, items.value.length - 1)))
const preview = computed(() => {
  if (tok.value === '/n' && arg.value) {
    const p = parseQuickAdd(arg.value, ui.selDate)
    return `New task “${p.title || '…'}” · ${relDate(p.date)}${p.time ? ', ' + fmtTime(p.time) : ''}${p.tags.length ? ' · ' + p.tags.map((t) => '#' + t).join(' ') : ''}`
  }
  if (slash.value && arg.value && items.value.length) return `${items.value[0].d} · “${arg.value}”`
  return ''
})
const show = computed(() => focused.value && (items.value.length > 0 || slash.value))
const empty = computed(() => (slash.value && !items.value.length ? `No command “${tok.value}”` : ''))
const hint = computed(() => {
  if (ui.mobile || !v.value) return ''
  return slash.value ? (arg.value ? '↵ run' : '↑↓ ↵') : '↵ add to ' + relDate(ui.selDate)
})

function run(c: string, a = '') {
  v.value = ''
  ci.value = 0
  input.value?.blur()
  switch (c) {
    case '/n': return a ? act.quickAdd(a) : act.newTask()
    case '/r': return act.newReminder({ title: a })
    case '/e': return act.newEvent({ title: a })
    case '/note': return act.newNote({ title: a })
    case '/a': case '/agents': return act.openAgents()
    case '/g': return act.openGithub()
    case '/roll': return act.openRollover()
    case '/keys': return act.openKeys()
    case '/trade': return act.openTrade()
    case '/ai': return act.openVoice('expanded', false)
    case '/voice': return act.openVoice('expanded', true)
    case '/merge': return act.mergeNotes()
    case '/t': return act.openTheme()
    case '/s': return act.openSettings(null)
    case '/find': return act.openSearch(a)
    case '/mail': return act.openMail()
    case '/inbox': return act.openInbox()
    case '/runtime': return act.openRuntime()
    case '/builder': return act.openBuilder()
    case '/sync': return act.openConnections()
    case '/account': return act.openAccount()
    case '/places': return act.openPlaces()
    case '/trip': return act.openTrip(a)
    default: ui.toast('Unknown command ' + c, 'help')
  }
}

function onKey(e: KeyboardEvent) {
  const list = items.value
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!list.length) return
    e.preventDefault()
    const n = list.length
    ci.value = (sel.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
    return
  }
  if (e.key === 'Tab' && list.length && slash.value && !hasSpace.value) {
    e.preventDefault()
    v.value = list[sel.value].c + ' '
    return
  }
  if (e.key === 'Escape') {
    v.value = ''
    ;(e.target as HTMLInputElement).blur()
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    if (!v.value.trim() && list.length && show.value) return run(list[sel.value].c)
    if (!v.value.trim()) return
    if (slash.value) {
      if (!arg.value && list.length && show.value) run(list[sel.value].c)
      else run(tok.value, arg.value)
    } else {
      const t = v.value
      v.value = ''
      act.quickAdd(t)
    }
  }
}

const blurLater = () => setTimeout(() => (focused.value = false), 120)

function globalKey(e: KeyboardEvent) {
  const tg = e.target as HTMLElement | null
  const typing = !!tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)
  if (!typing && e.key === '/' && !ui.stack.length) {
    e.preventDefault()
    input.value?.focus()
    v.value = '/'
    ci.value = 0
  }
}
onMounted(() => window.addEventListener('keydown', globalKey))
onBeforeUnmount(() => window.removeEventListener('keydown', globalKey))
</script>

<template>
  <div class="relative mt-2.5 flex-none">
    <div
      v-if="show"
      role="listbox"
      aria-label="Commands"
      class="glass-strong absolute bottom-[calc(100%+8px)] left-0 right-0 z-40 max-h-[360px] max-w-[520px] overflow-y-auto rounded-r2 p-1.5 [scrollbar-width:none]"
      style="animation: upIn 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.1)"
    >
      <div v-if="preview" class="mb-1 border-b border-sep px-2.5 pb-2.5 pt-2 text-[.84em] text-text2">{{ preview }}</div>
      <button
        v-for="(c, i) in items"
        :key="c.c"
        role="option"
        :aria-selected="i === sel"
        class="flex w-full cursor-pointer items-center gap-3 rounded-[10px] border-0 px-2.5 py-2 text-left"
        :style="{ background: i === sel ? 'var(--accent-soft)' : 'transparent' }"
        @mousedown.prevent="run(c.c, hasSpace ? arg : '')"
        @mouseenter="ci = i"
      >
        <span class="grid h-[30px] w-[30px] flex-none place-items-center rounded-lg bg-fill text-accent"><span class="ms text-[18px]">{{ c.i }}</span></span>
        <span class="min-w-[48px] font-mono text-[.86em] font-medium">{{ c.c }}</span>
        <span class="text-[.9em] text-text2">{{ c.d }}</span>
      </button>
      <div v-if="empty" class="p-3 text-[.88em] text-text3">{{ empty }}</div>
    </div>
    <div class="glass flex h-[46px] items-center gap-2.5 rounded-[23px] pl-2.5 pr-2">
      <span class="grid h-[26px] w-[26px] flex-none place-items-center rounded-lg bg-fill font-mono font-semibold text-accent">/</span>
      <input
        ref="input"
        v-model="v"
        aria-label="Command input"
        placeholder="Type / for commands, or add a task"
        autocomplete="off"
        enterkeyhint="go"
        class="h-full min-w-0 flex-1 border-0 bg-transparent text-[.95em]"
        @input="ci = 0"
        @keydown="onKey"
        @focus="focused = true"
        @blur="blurLater"
      />
      <span v-if="hint" class="whitespace-nowrap text-[.74em] text-text3">{{ hint }}</span>
    </div>
  </div>
</template>
