/** Todo view state: grouping, filters, sort, collapsed groups, the integration cards and the demo load state. */
import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { useUi } from '@/stores/ui'

export type TodoGroup = 'day' | 'tag'
export type TodoFilter = 'all' | 'open' | 'done' | 'notes' | 'rem'
export type TodoSort = 'time' | 'created' | 'title' | 'status'
export type CardId = 'agents' | 'github' | 'keys' | 'trading'
/** Prototype demo states for the list (Settings → Demo can switch them). */
export type TodoDemo = 'normal' | 'loading' | 'error' | 'empty'

const defaultCards = (): { id: CardId; on: boolean }[] => [
  { id: 'agents', on: true },
  { id: 'github', on: true },
  { id: 'keys', on: true },
  { id: 'trading', on: true },
]

export const useTodo = defineStore('todo', () => {
  const group = ref<TodoGroup>('day')
  const filter = ref<TodoFilter>('all')
  const tagFilter = ref<string | null>(null)
  const sort = ref<TodoSort>('time')
  const hideDone = ref(false)
  const collapsed = reactive<Record<string, boolean>>({})
  const cards = ref(defaultCards())
  const demo = ref<TodoDemo>('normal')

  function toggleGroup(k: string) {
    collapsed[k] = !collapsed[k]
  }
  function clearFilter() {
    filter.value = 'all'
    tagFilter.value = null
  }
  function moveCard(from: CardId | null, to: CardId) {
    if (!from || from === to) return
    const a = cards.value.slice()
    const i = a.findIndex((c) => c.id === from)
    const j = a.findIndex((c) => c.id === to)
    const [x] = a.splice(i, 1)
    a.splice(j, 0, x)
    cards.value = a
  }
  function toggleCard(id: CardId) {
    cards.value = cards.value.map((c) => (c.id === id ? { ...c, on: !c.on } : c))
  }
  function restoreCards() {
    cards.value = defaultCards()
    useUi().toast('Cards restored', 'dashboard_customize')
  }

  return { group, filter, tagFilter, sort, hideDone, collapsed, cards, demo, toggleGroup, clearFilter, moveCard, toggleCard, restoreCards }
})
