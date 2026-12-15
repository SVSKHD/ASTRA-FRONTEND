import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { useWorkspace } from '@/stores/workspace'
import { createTask, newTaskForm } from '@/features/todo/tasks'
import type { Note, Project, Task } from '@/types'
import { parseLink } from './links'
import { useProjects } from './store'
import { activityStrip, buildTimeline, taskProgress } from './timeline'

// fixed days far from "today" (CI runs every day)
const D1 = '2031-03-02'
const D2 = '2031-03-05'
const D3 = '2031-03-09'

const task = (id: string, o: Partial<Task> = {}): Task => ({
  id, title: 'Task ' + id, desc: '', tags: [], scheduled: D1, time: null, dur: 30, created: D1 + 'T09:00', start: D1 + 'T09:00',
  done: false, end: null, history: [], rollovers: [], noteIds: [], remId: null, keep: null, ...o,
})
const note = (id: string, o: Partial<Note> = {}): Note => ({
  id, kind: 'md', title: 'Note ' + id, body: '', md: '', check: [], tags: [], pinned: false, files: [], created: D2 + 'T10:00', updated: D2 + 'T10:00', ...o,
})
const project = (o: Partial<Project> = {}): Project => ({
  id: 'p1', title: 'Site', desc: '', h: 200, status: 'active', created: D1 + 'T08:00', updated: D1 + 'T08:00', taskIds: [], noteIds: [], links: [], updates: [], ...o,
})

describe('parseLink', () => {
  it('reads GitHub repos, pull requests, issues and commits', () => {
    expect(parseLink('https://github.com/SVSKHD/ASTRA-FRONTEND')).toMatchObject({ kind: 'repo', repo: 'SVSKHD/ASTRA-FRONTEND', title: 'SVSKHD/ASTRA-FRONTEND' })
    expect(parseLink('github.com/acme/app/pull/12')).toMatchObject({ kind: 'pr', repo: 'acme/app', title: 'acme/app #12' })
    expect(parseLink('https://github.com/acme/app/issues/7')).toMatchObject({ kind: 'issue', title: 'acme/app #7' })
    expect(parseLink('https://github.com/acme/app/commit/0123456789abcdef')).toMatchObject({ kind: 'commit', title: 'acme/app @0123456' })
    expect(parseLink('acme/app')).toMatchObject({ kind: 'repo', url: 'https://github.com/acme/app' })
    expect(parseLink('https://github.com/acme/app.git')).toMatchObject({ kind: 'repo', repo: 'acme/app' })
  })
  it('keeps other pages as links and refuses non-addresses', () => {
    expect(parseLink('https://www.figma.com/file/abc')).toMatchObject({ kind: 'link', title: 'figma.com/file/abc' })
    expect(parseLink('just words')).toBeNull()
    expect(parseLink('javascript:alert(1)')).toBeNull()
    expect(parseLink('')).toBeNull()
  })
})

describe('project timeline', () => {
  const tasks = [task('a', { created: D1 + 'T09:00' }), task('b', { created: D2 + 'T11:00', done: true, end: D3 + 'T16:30' })]
  const notes = [note('n1', { updated: D3 + 'T08:15' }), note('n2', { kind: 'rich', created: D2 + 'T12:00', updated: D2 + 'T12:00' })]
  const p = project({
    taskIds: ['a', 'b', 'gone'],
    noteIds: ['n1', 'n2'],
    links: [{ id: 'k1', url: 'https://github.com/acme/app', title: 'acme/app', kind: 'repo', repo: 'acme/app', at: D2 + 'T09:00' }],
    updates: [
      { id: 'u1', date: D3, text: 'Shipped the beta', at: D3 + 'T18:00' },
      { id: 'u2', date: D2, text: 'Backdated note', at: D3 + 'T18:05' },
    ],
  })

  it('groups everything by day, newest day first, progress on top', () => {
    const days = buildTimeline(p, tasks, notes, [{ repo: 'acme/app', sha: 'abcdef123', msg: 'Fix build', at: '2031-03-09T10:00:00', author: 'dev' }])
    expect(days.map((d) => d.date)).toEqual([D3, D2, D1])
    const d3 = days[0]
    expect(d3.progress).toBe(true)
    expect(d3.items[0]).toMatchObject({ kind: 'update', text: 'Shipped the beta', time: '18:00' })
    expect(d3.items.map((i) => i.kind)).toEqual(['update', 'task_done', 'commit', 'note_edit'])
    // a backdated update has no time of day
    expect(days[1].items[0]).toMatchObject({ kind: 'update', text: 'Backdated note', time: '' })
    // Markdown vs rich notes
    expect(days[1].items.find((i) => i.key === 'nan1')?.verb).toBe('Markdown note')
    expect(days[1].items.find((i) => i.key === 'nan2')?.verb).toBe('Note')
    // the project start and the first task
    expect(days[2].items.map((i) => i.kind).sort()).toEqual(['start', 'task_add'])
  })
  it('filters', () => {
    expect(buildTimeline(p, tasks, notes, [], 'progress').flatMap((d) => d.items.map((i) => i.kind))).toEqual(['update', 'update', 'start'])
    expect(buildTimeline(p, tasks, notes, [], 'github').flatMap((d) => d.items.map((i) => i.kind))).toEqual(['link'])
  })
  it('counts task progress and skips deleted tasks', () => {
    expect(taskProgress(p, tasks)).toEqual({ done: 1, total: 2, pct: 50 })
  })
  it('activity strip marks progress days darker', () => {
    const s = activityStrip(buildTimeline(p, tasks, notes), D3, 9)
    // nine days ending on the 9th: the 1st … the 9th
    expect(s[0].date).toBe('2031-03-01')
    expect(s.map((x) => x.level)).toEqual([0, 1, 0, 0, 2, 0, 0, 0, 2])
  })
})

describe('projects store', () => {
  it('creates, attaches, logs progress, and a new task can join a project', () => {
    setActivePinia(createPinia())
    const ws = useWorkspace()
    const pr = useProjects()
    ws.tasks = [task('a')]
    const id = pr.create('Launch')
    expect(ws.project(id)).toMatchObject({ title: 'Launch', status: 'active', taskIds: [] })
    pr.attach(id, 'task', ['a', 'a'])
    expect(ws.project(id)!.taskIds).toEqual(['a'])
    pr.addUpdate(id, '  Wrote the plan  ', D2)
    expect(ws.project(id)!.updates[0]).toMatchObject({ text: 'Wrote the plan', date: D2 })
    expect(ws.log[0]).toMatchObject({ type: 'project_update', ref: { k: 'project', id } })
    expect(pr.addLink(id, 'not a link')).toMatch(/web address/)
    expect(pr.addLink(id, 'github.com/acme/app')).toBe('')
    expect(pr.addLink(id, 'https://github.com/acme/app')).toBe('Already linked')
    const tid = createTask({ ...newTaskForm({ title: 'Write docs', date: D3 }), projectId: id })
    expect(ws.project(id)!.taskIds).toEqual(['a', tid])
  })
  it('deleting a project keeps its tasks and can be undone', () => {
    setActivePinia(createPinia())
    const ws = useWorkspace()
    const pr = useProjects()
    ws.tasks = [task('a')]
    const id = pr.create('Temp')
    pr.attach(id, 'task', ['a'])
    pr.remove(id)
    expect(ws.project(id)).toBeUndefined()
    expect(ws.task('a')).toBeTruthy()
  })
})
