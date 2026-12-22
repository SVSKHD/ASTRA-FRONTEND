import { createPinia, setActivePinia } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { Note, Task } from '@/types'
import { useNotesSelect } from './selection'

const note = (id: string, o: Partial<Note> = {}): Note => ({ id, title: 'Note ' + id, body: '', check: [], tags: [], pinned: false, files: [], created: '2026-12-05T08:00', updated: '2026-12-05T08:00', ...o })
const task = (id: string, noteIds: string[]): Task => ({
  id, title: 'Task ' + id, desc: '', tags: [], scheduled: '2026-12-05', time: null, dur: 30, created: '2026-12-05T08:00', start: '2026-12-05T08:00',
  done: false, end: null, history: [], rollovers: [], noteIds, remId: null, keep: null,
})

function setup() {
  setActivePinia(createPinia())
  const ws = useWorkspace()
  const ui = useUi()
  ws.notes = [note('a'), note('b', { pinned: true }), note('c'), note('d')]
  ws.tasks = [task('t1', ['a', 'd']), task('t2', ['c'])]
  const s = useNotesSelect()
  s.visible = ['a', 'b', 'c', 'd']
  return { ws, ui, s }
}
const lastUndo = (ui: ReturnType<typeof useUi>) => ui.toastState?.undo as (() => void) | null

describe('notes multi-select', () => {
  it('enters with a note, toggles, ranges and selects all', () => {
    const { s } = setup()
    s.enter('a')
    expect(s.ids).toEqual(['a'])
    s.range('c')
    expect(s.ids.sort()).toEqual(['a', 'b', 'c'])
    s.selectAll()
    expect(s.ids.sort()).toEqual(['a', 'b', 'c', 'd'])
    s.selectAll()
    expect(s.ids).toEqual([])
  })

  it('deletes the selected notes and their task links; one Undo brings everything back', () => {
    const { ws, ui, s } = setup()
    s.enter('a')
    s.toggle('c')
    s.remove()
    expect(ws.notes.map((n) => n.id)).toEqual(['b', 'd'])
    expect(ws.tasks.map((t) => t.noteIds)).toEqual([['d'], []])
    expect(ui.toastState?.msg).toBe('Deleted 2 notes')
    expect(s.active).toBe(false)
    lastUndo(ui)!()
    expect(ws.notes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(ws.tasks.map((t) => t.noteIds)).toEqual([['a', 'd'], ['c']])
  })

  it('pins the selection, or unpins it when all are pinned', () => {
    const { ws, s } = setup()
    s.enter('a')
    s.toggle('b')
    s.pin()
    expect(ws.notes.filter((n) => n.pinned).map((n) => n.id)).toEqual(['a', 'b'])
    s.enter('a')
    s.toggle('b')
    expect(s.allPinned).toBe(true)
    s.pin()
    expect(ws.notes.filter((n) => n.pinned).map((n) => n.id)).toEqual([])
  })

  it('notes that leave the view (search, filter) leave the selection', async () => {
    const { s } = setup()
    s.enter('a')
    s.toggle('b')
    s.visible = ['b', 'c']
    await Promise.resolve()
    expect(s.ids).toEqual(['b'])
  })
  it('archives and brings back with one Undo; a swipe delete is one note with Undo', () => {
    const { ws, ui, s } = setup()
    s.archiveIds(['a', 'b'], true)
    expect(ws.notes.filter((n) => n.archived).map((n) => n.id)).toEqual(['a', 'b'])
    ;(ui.toastState?.undo as () => void)()
    expect(ws.notes.some((n) => n.archived)).toBe(false)
    s.removeIds(['c'])
    expect(ws.notes.map((n) => n.id)).toEqual(['a', 'b', 'd'])
    expect(ui.toastState?.msg).toBe('Deleted “Note c”')
  })

})
