import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { useWorkspace } from '@/stores/workspace'
import { createTask, newTaskForm } from './tasks'

describe('new task checklist', () => {
  it('saves the checklist with the task, skipping empty items', () => {
    setActivePinia(createPinia())
    const ws = useWorkspace()
    ws.tasks = []
    const f = newTaskForm({ title: 'Ship release', date: '2030-01-02' })
    f.checklist = [
      { id: 'c1', t: ' Write notes ', d: false },
      { id: 'c2', t: '   ', d: false },
      { id: 'c3', t: 'Tag build', d: true },
    ]
    const id = createTask(f)
    const t = ws.task(id)!
    expect(t.checklist).toEqual([
      { id: 'c1', t: 'Write notes', d: false },
      { id: 'c3', t: 'Tag build', d: true },
    ])
  })
  it('adds no checklist field when there is none', () => {
    setActivePinia(createPinia())
    const ws = useWorkspace()
    ws.tasks = []
    const id = createTask(newTaskForm({ title: 'Plain', date: '2030-01-02' }))
    expect('checklist' in ws.task(id)!).toBe(false)
  })
})
