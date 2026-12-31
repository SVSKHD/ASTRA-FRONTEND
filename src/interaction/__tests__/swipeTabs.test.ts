import { afterEach, describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, withDirectives } from 'vue'
import { vRoving } from '../roving'
import { swipeDirection, vSwipeTabs } from '../swipeTabs'

const apps: { unmount(): void }[] = []
afterEach(() => {
  apps.splice(0).forEach((a) => a.unmount())
  document.body.innerHTML = ''
})

function mountScreen() {
  const host = document.body.appendChild(document.createElement('div'))
  const sel = ref(0)
  const app = createApp(
    defineComponent({
      setup: () => () => [
        withDirectives(
          h('div', { role: 'tablist', 'aria-label': 'Sections' }, ['A', 'B', 'C'].map((l, i) => h('button', { role: 'tab', 'aria-selected': String(sel.value === i), onClick: () => (sel.value = i) }, l))),
          [[vRoving]],
        ),
        withDirectives(h('div', { id: 'pane' }, [h('p', { id: 'text' }, 'x'), h('textarea', { id: 'field' }), h('div', { id: 'row', style: 'touch-action: pan-y' }, 'row')]), [[vSwipeTabs, 'Sections']]),
      ],
    }),
  )
  app.mount(host)
  apps.push(app)
  const swipe = async (id: string, from: [number, number], to: [number, number], fingers = 1) => {
    const el = document.getElementById(id)!
    const fire = (type: string, [x, y]: [number, number], down: number) => {
      const e = new Event(type, { bubbles: true })
      const t = { clientX: x, clientY: y }
      Object.assign(e, { touches: Array(down).fill(t), changedTouches: [t] })
      el.dispatchEvent(e)
    }
    fire('touchstart', from, fingers)
    fire('touchend', to, 0)
    await nextTick()
  }
  return { sel, swipe }
}

describe('swipeDirection', () => {
  it('needs a quick, long, mostly sideways move', () => {
    expect(swipeDirection(-120, 10, 200)).toBe(1)
    expect(swipeDirection(120, 10, 200)).toBe(-1)
    expect(swipeDirection(-30, 0, 100)).toBe(0)
    expect(swipeDirection(-120, 100, 200)).toBe(0)
    expect(swipeDirection(-120, 0, 2000)).toBe(0)
  })
})

describe('v-swipe-tabs', () => {
  it('goes to the next and previous tab and stops at the ends', async () => {
    const { sel, swipe } = mountScreen()
    await swipe('text', [300, 100], [150, 105])
    expect(sel.value).toBe(1)
    await swipe('text', [300, 100], [150, 105])
    await swipe('text', [300, 100], [150, 105])
    expect(sel.value).toBe(2)
    await swipe('text', [150, 100], [300, 100])
    expect(sel.value).toBe(1)
  })
  it('claims a sideways move, so the browser does not go back, but never a vertical scroll', () => {
    mountScreen()
    const el = document.getElementById('text')!
    const fire = (type: string, x: number, y: number) => {
      const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: [{ clientX: x, clientY: y }] })
      el.dispatchEvent(e)
      return e.defaultPrevented
    }
    fire('touchstart', 100, 100)
    expect(fire('touchmove', 130, 102)).toBe(true)
    fire('touchstart', 100, 100)
    expect(fire('touchmove', 103, 140)).toBe(false)
  })
  it('leaves fields, rows with their own swipe, the screen edge and pinches alone', async () => {
    const { sel, swipe } = mountScreen()
    await swipe('field', [300, 100], [150, 100])
    await swipe('row', [300, 100], [150, 100])
    await swipe('text', [window.innerWidth - 5, 100], [150, 100])
    await swipe('text', [300, 100], [150, 100], 2)
    expect(sel.value).toBe(0)
  })
})
