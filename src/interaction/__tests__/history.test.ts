import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { useUi } from '@/stores/ui'
import { bindDialogHistory } from '../history'

describe('back gesture closes the top dialog', () => {
  it('pushes one entry per dialog and closes on popstate', async () => {
    setActivePinia(createPinia())
    const ui = useUi()
    const push = vi.spyOn(history, 'pushState')
    const go = vi.spyOn(history, 'go').mockImplementation(() => {})
    const off = bindDialogHistory(ui)
    ui.open('theme')
    await nextTick()
    ui.open('settings')
    await nextTick()
    expect(push).toHaveBeenCalledTimes(2)

    // Back: the browser is now on the entry for depth 1
    vi.spyOn(history, 'state', 'get').mockReturnValue({ astraDlg: 1 })
    window.dispatchEvent(new PopStateEvent('popstate'))
    await nextTick()
    expect(ui.stack).toEqual(['theme'])
    expect(go).not.toHaveBeenCalled()

    // closing in the UI pops its own entry
    ui.close('theme')
    await nextTick()
    expect(go).toHaveBeenCalledWith(-1)
    off()
  })
})
