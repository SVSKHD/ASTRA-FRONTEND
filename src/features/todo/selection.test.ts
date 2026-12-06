import { createPinia, setActivePinia } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { Task } from '@/types'
import { useTodoSelect } from './selection'

const task = (id: string, o: Partial<Task> = {}): Task => ({
  id, title: 'Task ' + id, desc: '', tags: [], scheduled: '2026-12-05', time: null, dur: 30, created: '2026-12-05T08:00', start: '2026-12-05T08:00',
  done: false, end: null, history: [], rollovers: [], noteIds: [], remId: null, keep: null, ...o,
})

function setup() {
  setActivePinia(createPinia())
  const ws = useWorkspace()
  const ui = useUi()
  ws.tasks = [task('a'), task('b', { tags: ['work'] }), task('c', { done: true, end: '2026-12-05T09:00' }), task('d')]
  ws.log = []
  const s = useTodoSelect()
  s.visible = ['a', 'b', 'c', 'd']
  return { ws, ui, s }
}
const lastUndo = (ui: ReturnType<typeof useUi>) => ui.toastState?.undo as (() => void) | null

describe('todo multi-select', () => {
  it('enters with the long-pressed row and toggles', () => {
    const { s } = setup()
    s.enter('b')
    expect(s.active).toBe(true)
    expect(s.ids).toEqual(['b'])
    s.toggle('a')
    s.toggle('b')
    expect(s.ids).toEqual(['a'])
  })

  it('shift-click selects a range; select all toggles', () => {
    const { s } = setup()
    s.enter('a')
    s.range('c')
    expect(s.ids.sort()).toEqual(['a', 'b', 'c'])
    s.selectAll()
    expect(s.allSelected).toBe(true)
    s.selectAll()
    expect(s.ids).toEqual([])
  })

  it('completes all with one undo, and logs each task', () => {
    const { s, ws, ui } = setup()
    s.enter('a')
    s.toggle('c')
    s.toggle('d')
    s.complete()
    expect(ws.tasks.filter((t) => t.done).map((t) => t.id).sort()).toEqual(['a', 'c', 'd'])
    expect(ws.log.filter((l) => l.type === 'task_done')).toHaveLength(2) // c was already done
    expect(s.active).toBe(false)
    lastUndo(ui)!()
    expect(ws.tasks.filter((t) => t.done).map((t) => t.id)).toEqual(['c'])
    expect(ws.log).toHaveLength(0)
  })

  it('reopens when every selected task is done', () => {
    const { s, ws } = setup()
    s.enter('c')
    expect(s.allDone).toBe(true)
    s.complete()
    expect(ws.task('c')!.done).toBe(false)
    expect(ws.task('c')!.history.at(-1)!.type).toBe('reopened')
  })

  it('moves to a date', () => {
    const { s, ws, ui } = setup()
    s.enter('a')
    s.toggle('b')
    s.moveTo('2026-12-08')
    expect(ws.tasks.filter((t) => t.scheduled === '2026-12-08').map((t) => t.id)).toEqual(['a', 'b'])
    lastUndo(ui)!()
    expect(ws.tasks.every((t) => t.scheduled === '2026-12-05')).toBe(true)
  })

  it('tags: adds to all, or removes when all have it', () => {
    const { s, ws } = setup()
    s.enter('a')
    s.toggle('b')
    s.setTag('work', true)
    expect(ws.task('a')!.tags).toEqual(['work'])
    expect(ws.task('b')!.tags).toEqual(['work'])
    s.setTag('work', false)
    expect(ws.task('a')!.tags).toEqual([])
    expect(s.active).toBe(true) // tagging keeps the selection
  })

  it('deletes with undo that brings them back', () => {
    const { s, ws, ui } = setup()
    s.enter('a')
    s.toggle('d')
    s.remove()
    expect(ws.tasks.map((t) => t.id)).toEqual(['b', 'c'])
    lastUndo(ui)!()
    expect(ws.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('drops rows that leave the list, and ends on day change', async () => {
    const { s, ui } = setup()
    s.enter('a')
    s.toggle('b')
    s.visible = ['b', 'c']
    await Promise.resolve()
    expect(s.ids).toEqual(['b'])
    // any other day than the one shown (never a fixed date: CI runs on any day)
    ui.setDate(ui.selDate === '2030-01-01' ? '2030-01-02' : '2030-01-01')
    await Promise.resolve()
    expect(s.active).toBe(false)
  })
})
