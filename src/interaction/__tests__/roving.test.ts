import { describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, withDirectives } from 'vue'
import { rovingTarget, vRoving } from '../roving'

function mountTabs(disabled: number[] = []) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const sel = ref(1)
  const C = defineComponent({
    setup: () => () =>
      withDirectives(
        h(
          'div',
          { role: 'tablist' },
          ['A', 'B', 'C', 'D'].map((l, i) => h('button', { role: 'tab', 'aria-selected': String(sel.value === i), disabled: disabled.includes(i), onClick: () => (sel.value = i) }, l)),
        ),
        [[vRoving]],
      ),
  })
  const app = createApp(C)
  app.mount(el)
  const tabs = () => [...el.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const key = async (k: string, mods: KeyboardEventInit = {}) => {
    ;(document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...mods }))
    await nextTick()
  }
  return { sel, tabs, key, app, el }
}

describe('v-roving (keyboard for tab rows)', () => {
  it('one tab stop: the selected tab', async () => {
    const { tabs } = mountTabs()
    await nextTick()
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1, -1])
  })

  it('arrows move and select, wrapping; Home / End jump', async () => {
    const { sel, tabs, key } = mountTabs()
    tabs()[1].focus()
    await key('ArrowRight')
    expect(sel.value).toBe(2)
    expect(document.activeElement).toBe(tabs()[2])
    await key('ArrowRight')
    await key('ArrowRight')
    expect(sel.value).toBe(0) // wrapped
    await key('ArrowLeft')
    expect(sel.value).toBe(3)
    await key('Home')
    expect(sel.value).toBe(0)
    await key('End')
    expect(sel.value).toBe(3)
    await nextTick()
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, -1, -1, 0])
  })

  it('skips disabled tabs and leaves modified keys alone', async () => {
    const { sel, tabs, key } = mountTabs([2])
    tabs()[1].focus()
    await key('ArrowRight')
    expect(sel.value).toBe(3)
    await key('ArrowLeft', { altKey: true })
    expect(sel.value).toBe(3)
  })

  it('right-to-left swaps ← and →', () => {
    const items = [1, 2, 3].map(() => document.createElement('button'))
    expect(rovingTarget(items, items[0], 'ArrowLeft', true)).toBe(items[1])
    expect(rovingTarget(items, items[0], 'ArrowRight', true)).toBe(items[2])
    expect(rovingTarget(items, items[0], 'Enter')).toBeNull()
  })
})
