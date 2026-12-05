import { convertLegacy, legacyCounts, type LegacyWorkspace } from '../legacyImport'

const at = (s: string) => new Date(s).getTime()
const SRC: LegacyWorkspace = {
  tags: ['work', 'home'],
  todos: [
    { id: 1, text: 'Buy milk', done: false, status: 'pending', tag: 'home', description: '', createdAt: at('2026-11-01T08:00'), updatedAt: at('2026-11-01T08:00'), reminderIds: [5], noteIds: [9] },
    { id: 2, text: 'Ship release', done: true, status: 'done', tag: 'work', completedAt: at('2026-11-20T17:30'), createdAt: at('2026-11-19T09:00') },
    { id: 3, text: 'Call at 3', done: false, startAt: at('2026-12-09T15:00'), endAt: at('2026-12-09T15:45'), createdAt: at('2026-12-01T10:00') },
    { id: 4, text: 'Old thing', done: false, archivedAt: at('2026-10-01T10:00') },
    { id: 6, text: 'Child step', done: false, parentId: 1, createdAt: at('2026-11-02T08:00') },
  ],
  tasks: [{ id: 7, title: 'Write spec', tag: 'work', done: false, status: 'progress', deadline: '2026-12-15', notes: 'Details here', repo: 'SVSKHD/x', createdAt: at('2026-11-10T09:00'), updatedAt: at('2026-11-12T11:00') }],
  notes: [
    { id: 9, text: '# Meeting notes\n- item one', tags: ['work'], pinned: true, ts: at('2026-11-05T10:00'), createdAt: at('2026-11-05T10:00'), updatedAt: at('2026-11-06T10:00') },
    { id: 10, text: 'plain text note', title: 'Groceries', createdAt: at('2026-11-07T10:00') },
  ],
  reminders: [
    { id: 5, title: 'Milk run', note: '', start: '2026-12-06T18:30', repeat: { type: 'none' }, priority: 'normal', acknowledgedAt: null, cancelledAt: null, createdAt: at('2026-11-01T08:00') },
    { id: 11, title: 'Standup', start: '2026-12-07T09:30', repeat: { type: 'weeks', n: 1, weekdays: [1, 3] }, priority: 'high', createdAt: at('2026-11-01T08:00') },
    { id: 12, title: 'Gone', start: '2026-12-07T09:30', repeat: { type: 'none' }, cancelledAt: at('2026-11-02T08:00') },
  ],
}
const o = { today: '2026-12-05', now: '2026-12-05T10:00', have: new Set<string>() }

describe('dev01 workspace import', () => {
  it('converts todos and tasks into tasks on the right day', () => {
    const c = convertLegacy(SRC, o)
    const byId = Object.fromEntries(c.tasks.map((t) => [t.id, t]))
    expect(Object.keys(byId).sort()).toEqual(['l1-task-7', 'l1-todo-1', 'l1-todo-2', 'l1-todo-3', 'l1-todo-6'])
    // open, unscheduled: today (dev01 carried open items forward)
    expect(byId['l1-todo-1']).toMatchObject({ title: 'Buy milk', scheduled: '2026-12-05', done: false, tags: ['home'], remId: 'l1-rem-5', noteIds: ['l1-note-9'] })
    // done: the day it was finished
    expect(byId['l1-todo-2']).toMatchObject({ scheduled: '2026-11-20', done: true, end: '2026-11-20T17:30', created: '2026-11-19T09:00' })
    expect(byId['l1-todo-2'].history).toEqual([{ type: 'done', at: '2026-11-20T17:30' }])
    // scheduled time and duration kept
    expect(byId['l1-todo-3']).toMatchObject({ scheduled: '2026-12-09', time: '15:00', dur: 45 })
    // a task's deadline becomes its day; notes and repo go to the description
    expect(byId['l1-task-7']).toMatchObject({ title: 'Write spec', scheduled: '2026-12-15', desc: 'Details here\n\nRepo: SVSKHD/x' })
    expect((byId['l1-todo-6'].legacy as { parentId: number }).parentId).toBe(1)
    expect(c.skipped.archived).toBe(1)
  })

  it('converts notes as Markdown with titles', () => {
    const c = convertLegacy(SRC, o)
    expect(c.notes[0]).toMatchObject({ id: 'l1-note-9', kind: 'md', md: '# Meeting notes\n- item one', title: 'Meeting notes', pinned: true, tags: ['work'], created: '2026-11-05T10:00', updated: '2026-11-06T10:00' })
    expect(c.notes[1]).toMatchObject({ id: 'l1-note-10', title: 'Groceries', md: 'plain text note' })
  })

  it('converts reminders with their repeat rule and drops cancelled ones', () => {
    const c = convertLegacy(SRC, o)
    expect(c.reminders.map((r) => r.id)).toEqual(['l1-rem-5', 'l1-rem-11'])
    expect(c.reminders[0]).toMatchObject({ date: '2026-12-06', time: '18:30', priority: 'medium', done: false })
    expect(c.reminders[1].rec).toMatchObject({ freq: 'weekly', days: [1, 3], interval: 1 })
    expect(c.reminders[1].priority).toBe('high')
    expect(c.skipped.cancelled).toBe(1)
  })

  it('collects tags and never duplicates on a second import', () => {
    const first = convertLegacy(SRC, o)
    expect(first.tags.sort()).toEqual(['home', 'work'])
    const have = new Set([...first.tasks, ...first.notes, ...first.reminders].map((x) => x.id))
    const again = convertLegacy(SRC, { ...o, have })
    expect(again.tasks.length + again.notes.length + again.reminders.length).toBe(0)
    expect(again.skipped.already).toBe(have.size)
  })

  it('brings over only real tasks: goal items and items filed under a goal stay in dev01', () => {
    const src: LegacyWorkspace = {
      todos: [
        { id: 20, text: 'Plain todo', done: false },
        { id: 21, text: 'Milestone from goal', done: false, sourceRef: { collection: 'goals', id: 3 } },
        { id: 22, text: 'Checklist point', done: false, sourceRef: { collection: 'goalChecklist', id: 8 } },
        { id: 23, text: 'Added under a goal', done: false, goalIds: [3] },
        { id: 24, text: 'Moved from an idea', done: false, sourceRef: { collection: 'ideas', id: 1 } },
      ],
      tasks: [{ id: 30, title: 'Goal task', done: false, sourceRef: { collection: 'goals', id: 4 } }],
      reminders: [{ id: 40, title: 'Goal nudge', start: '2026-12-07T09:00', sourceRef: { collection: 'goals', id: 3 } }],
    }
    const c = convertLegacy(src, o)
    expect(c.tasks.map((t) => t.title)).toEqual(['Plain todo', 'Moved from an idea'])
    expect(c.reminders).toEqual([])
    expect(c.skipped.goals).toBe(5)
    expect(c.goalItemIds.sort()).toEqual(['l1-rem-40', 'l1-task-30', 'l1-todo-21', 'l1-todo-22', 'l1-todo-23'])
  })

  it('tolerates missing or malformed lists', () => {
    expect(convertLegacy({ todos: null as unknown as [], notes: [{ id: 1 }] }, o).notes[0].title).toBe('')
    expect(legacyCounts({})).toEqual({ todos: 0, tasks: 0, notes: 0, reminders: 0 })
  })
})
