import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import KeyImportDialog from './KeyImportDialog.vue'
import { useIntegrations } from './store'
import { useWorkspace } from '@/stores/workspace'
import { useUi } from '@/stores/ui'
import type { EnvKey } from '@/types'

const save = vi.fn()
let w: ReturnType<typeof mount>
beforeEach(() => {
  setActivePinia(createPinia())
  const st = useIntegrations()
  ;(st as unknown as { live: boolean }).live = true
  st.saveSettingLive = save.mockReset().mockResolvedValue('')
  useWorkspace().keys = [{ id: 'a', key: 'GEMINI_API_KEY', reauth: true }, { id: 'b', key: 'AI_MODEL_PRICES', reauth: false }, { id: 'c', key: 'OPENAI_API_KEY', reauth: true }] as unknown as EnvKey[]
  w = mount(KeyImportDialog, { global: { stubs: { MiniDialog: { template: '<div><slot /></div>' }, SegPills: true } } })
})
const go = async () => {
  await w.find('[data-import-go]').trigger('click')
  await flushPromises()
}
const prices = '{"google:gemini-3.5-flash-lite":{"input":0.30,"output":2.50}}'

it('saves a plain setting without a password, JSON intact', async () => {
  const close = vi.spyOn(useUi(), 'close')
  await w.find('textarea').setValue('AI_MODEL_PRICES=' + prices)
  expect(w.find('[data-import-password]').exists()).toBe(false)
  await go()
  expect(save.mock.calls).toEqual([['AI_MODEL_PRICES', prices, undefined]])
  expect(close).toHaveBeenCalledWith('kImp')
})
it('asks for the password before sending a secret, and sends it with that secret only', async () => {
  await w.find('textarea').setValue('GEMINI_API_KEY=abc123\nAI_MODEL_PRICES=' + prices)
  await go()
  expect(save).not.toHaveBeenCalled()
  await w.find('[data-import-password]').setValue('pass-word')
  await go()
  expect(save.mock.calls).toEqual([['GEMINI_API_KEY', 'abc123', 'pass-word'], ['AI_MODEL_PRICES', prices, undefined]])
})
it('tries a wrong password once, keeps what was refused and says why; never sends an example value', async () => {
  save.mockImplementation(async (k: string) => (k === 'GEMINI_API_KEY' ? 'That password was not accepted.' : ''))
  await w.find('textarea').setValue('GEMINI_API_KEY=abc\nOPENAI_API_KEY=def\nAI_MODEL_PRICES=' + prices)
  await w.find('[data-import-password]').setValue('wrong')
  await go()
  expect(save.mock.calls.map((c) => c[0])).toEqual(['GEMINI_API_KEY', 'AI_MODEL_PRICES'])
  expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('GEMINI_API_KEY=abc\nOPENAI_API_KEY=def')
  expect(w.find('[data-import-error="GEMINI_API_KEY"]').text()).toContain('not accepted')
  save.mockClear()
  await w.find('textarea').setValue('GEMINI_API_KEY=your-existing-key')
  await w.find('[data-import-password]').setValue('right')
  await go()
  expect(save).not.toHaveBeenCalled()
  expect(w.find('[data-import-error]').text()).toContain('example')
})
