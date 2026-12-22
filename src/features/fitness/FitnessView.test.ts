import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FitnessView from './FitnessView.vue'
import { useFitnessUi } from './store'
import { useAuth } from '@/stores/auth'
import { useWorkspace } from '@/stores/workspace'

describe('FitnessView', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('searches, opens real details, saves a routine, logs a set and shows it in history', async () => {
    vi.stubEnv('VITE_ADAPTER', 'mock')
    vi.stubEnv('VITE_START_SIGNED_IN', '1')
    const pinia = createPinia()
    setActivePinia(pinia)
    const fitness = useFitnessUi()
    const auth = useAuth()
    auth.set({ ph: null })
    const ws = useWorkspace()
    const wrapper = mount(FitnessView, { global: { plugins: [pinia] } })
    const button = (text: string) => {
      const match = wrapper.findAll('button').find(b => b.text().trim().includes(text))
      if (!match) throw new Error('Missing button: ' + text)
      return match
    }
    await wrapper.get('input[type="search"]').setValue('Dumbbell Bench Press')
    await button('Dumbbell Bench Press').trigger('click')
    expect(wrapper.text()).toContain('How to perform')
    await button('Add to workout').trigger('click')
    fitness.view = 'workout'
    await nextTick()
    await wrapper.get('input[placeholder="Name your routine"]').setValue('Test routine')
    await button('Save routine').trigger('click')
    expect(ws.fitness).toHaveLength(1)
    await button('Start workout').trigger('click')
    const fields = wrapper.findAll('input[inputmode]')
    await fields[0].setValue('10')
    await fields[1].setValue('20')
    await wrapper.get('form').trigger('submit')
    await button('60s').trigger('click')
    expect(wrapper.get('[role="timer"]').text()).toBe('01:00')
    await button('Finish workout').trigger('click')
    expect(fitness.view).toBe('history')
    expect(wrapper.text()).toContain('200')
    const record = ws.fitness.find(r => r.kind === 'session')
    expect(record?.kind === 'session' && record.sets[0].reps).toBe(10)
    // Sign-out also clears active component state.
    auth.set({ ph: 'out' })
    await nextTick()
    expect(fitness.view).toBe('library')
    wrapper.unmount()
  })
})
