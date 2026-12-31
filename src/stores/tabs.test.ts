import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { TABS, isTabId, useUi, type TabId } from '@/stores/ui'

function fresh(stored?: string | null) {
  localStorage.clear()
  if (stored != null) localStorage.setItem('pw-tab', stored)
  setActivePinia(createPinia())
  return useUi()
}

describe('primary navigation', () => {
  beforeEach(() => localStorage.clear())

  it('has exactly eight tabs in order, the Trade journal last', () => {
    expect(TABS.map((t) => t.id)).toEqual(['todo', 'calendar', 'notes', 'timeline', 'chat', 'fitness', 'learning', 'journal'])
    expect(TABS.map((t) => t.l)).toEqual(['Todo', 'Calendar', 'Notes', 'Timeline', 'Chat', 'Fitness', 'Learning', 'Trade journal'])
    expect(TABS.some((t) => /gemini/i.test(t.l))).toBe(false)
  })

  it('restores a stored tab, including Chat', () => {
    expect(fresh('chat').tab).toBe('chat')
    expect(fresh('timeline').tab).toBe('timeline')
    expect(fresh('fitness').tab).toBe('fitness')
    expect(fresh('learning').tab).toBe('learning')
  })

  it('ignores a stored tab id it does not know', () => {
    for (const bad of ['gemini', 'settings', '', '  todo', '{"x":1}', 'TODO']) expect(fresh(bad).tab).toBe('todo')
    expect(fresh(null).tab).toBe('todo')
  })

  it('persists a tab switch and slides the right way', () => {
    const ui = fresh('notes')
    ui.setTab('chat')
    expect(ui.tab).toBe('chat')
    expect(localStorage.getItem('pw-tab')).toBe('chat')
    expect(ui.tabDir).toBe(1)
    ui.setTab('todo')
    expect(ui.tabDir).toBe(-1)
  })

  it('refuses an unknown tab at runtime', () => {
    const ui = fresh('calendar')
    ui.setTab('gemini' as TabId)
    expect(ui.tab).toBe('calendar')
    expect(localStorage.getItem('pw-tab')).toBe('calendar')
  })

  it('isTabId accepts only known ids', () => {
    expect(isTabId('chat')).toBe(true)
    expect(isTabId('nope')).toBe(false)
    expect(isTabId(3)).toBe(false)
    expect(isTabId(undefined)).toBe(false)
  })
})
