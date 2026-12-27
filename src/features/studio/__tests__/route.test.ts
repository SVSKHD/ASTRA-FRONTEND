import { flushPromises } from '@vue/test-utils'

const load = async (path: string) => {
  vi.resetModules()
  history.replaceState(null, '', path)
  return (await import('../route')).useStudioRoute()
}
const popped = async (act: () => void) => {
  const p = new Promise((ok) => window.addEventListener('popstate', ok, { once: true }))
  act()
  await p
  await flushPromises()
}
afterEach(() => history.replaceState(null, '', '/'))

describe('/studio addresses', () => {
  it('reads list, access and project', async () => {
    const { parseStudioPath: p } = await import('../route')
    expect(p('/')).toBeNull()
    expect(p('/studios')).toBeNull()
    expect(p('/studio/')).toEqual({ view: 'list' })
    expect(p('/studio/access')).toEqual({ view: 'access' })
    expect(p('/studio/p/svskhd/a.b-1')).toEqual({ view: 'project', brand: 'svskhd', id: 'a.b-1' })
    expect(p('/studio/p/svskhd/%E0%A4%A')).toEqual({ view: 'list' })
  })
  it('from the menu: project, back to the list, back to the workspace', async () => {
    const r = await load('/')
    r.enter()
    r.go({ view: 'project', brand: 'svskhd', id: 'p1' })
    expect([r.open.value, location.pathname]).toEqual([true, '/studio/p/svskhd/p1'])
    await popped(() => r.up())
    expect([r.place.value, location.pathname]).toEqual([{ view: 'list' }, '/studio'])
    await popped(() => r.leave())
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
  })
  it('leaves from a project in one step', async () => {
    const r = await load('/')
    r.enter()
    r.go({ view: 'project', brand: 'svskhd', id: 'p1' })
    await popped(() => r.leave())
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
  })
  it('opened by address there is no entry below', async () => {
    const r = await load('/studio/p/svskhd/p1')
    r.up()
    expect(location.pathname).toBe('/studio')
    r.leave()
    expect([r.open.value, location.pathname]).toEqual([false, '/'])
  })
})
