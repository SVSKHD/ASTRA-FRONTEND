import { flushPromises } from '@vue/test-utils'

const load = async (path: string) => {
  vi.resetModules()
  history.replaceState(null, '', path)
  return (await import('../route')).useStorageRoute()
}
afterEach(() => history.replaceState(null, '', '/'))

describe('/storage', () => {
  it('opens by address, and leaving goes to the workspace', async () => {
    const r = await load('/storage/')
    expect(r.open.value).toBe(true)
    r.leave()
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
  })
  it('opens from the menu, and Back returns', async () => {
    const r = await load('/')
    expect(r.open.value).toBe(false)
    r.enter()
    expect([r.open.value, location.pathname]).toEqual([true, '/storage'])
    const popped = new Promise((ok) => window.addEventListener('popstate', ok, { once: true }))
    history.back()
    await popped
    await flushPromises()
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
  })
})
