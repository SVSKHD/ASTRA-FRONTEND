import { setActivePinia, createPinia } from 'pinia'
import { useWorkspace } from '@/stores/workspace'
import { acceptAllFixes, aiPending, analyze, applyChanges, undoAi, wordDiff } from './suggestions'

describe('Bubbles suggestions', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('finds spelling and grammar fixes and applies them', () => {
    const ws = useWorkspace()
    const t = ws.task('t2')! // "Draft Q1 budget sheet" — desc has "contracter" and "teh"
    const a = analyze(t, ws.tasks)
    expect(a.ch.map((c) => c.to)).toEqual(expect.arrayContaining(['contractor', 'the']))
    const p = applyChanges(t, a, Object.fromEntries(a.ch.map((c) => [c.id, true])))
    expect(p.desc).toContain('contractor estimates for the next quarter.')
  })

  it('accepting all fixes keeps the original for undo and clears the pending flag', () => {
    const ws = useWorkspace()
    const before = { ...ws.task('t2')! }
    expect(aiPending(ws.task('t2')!)).toBe(true)
    acceptAllFixes('t2')
    expect(ws.task('t2')!.desc).not.toBe(before.desc)
    expect(ws.log[0].type).toBe('ai_accept')
    expect(undoAi('t2')).toBe(true)
    expect(ws.task('t2')!.desc).toBe(before.desc)
  })

  it('diffs words', () => {
    const d = wordDiff('teh plan', 'the plan')
    expect(d.filter((x) => x.kind === 'd').map((x) => x.t)).toEqual(['teh'])
    expect(d.filter((x) => x.kind === 'a').map((x) => x.t)).toEqual(['the'])
  })
})

describe('voice: create-task requests are not answered with a task count', () => {
  it('reads the title from the common ways of asking', async () => {
    const { createTaskTitle } = await import('./store')
    expect(createTaskTitle('Create a task to call the bank')).toBe('Call the bank')
    expect(createTaskTitle('add task review PR 42.')).toBe('Review PR 42')
    expect(createTaskTitle('please create a new task for the Jenkins deploy')).toBe('The Jenkins deploy')
    expect(createTaskTitle('remind me to pay rent')).toBe('Pay rent')
    expect(createTaskTitle('call the bank ani oka task add cheyyi')).toBe('Call the bank')
    expect(createTaskTitle('how many tasks do I have today')).toBeNull()
    expect(createTaskTitle('what tasks are open')).toBeNull()
  })
})

describe('Bubbles: fitness voice commands', () => {
  it('a workout command is not mistaken for a task', async () => {
    const { parseFitness } = await import('@/features/fitness/voice')
    const { createTaskTitle } = await import('./store')
    expect(createTaskTitle('log 12 reps')).toBeNull()
    expect(parseFitness('log 12 reps')).toEqual({ intent: 'log_reps', reps: 12 })
    expect(parseFitness('add a task to call the gym')).toBeNull()
  })
})

describe('Bubbles: places voice commands', () => {
  it('places commands come before task creation and never become tasks', async () => {
    const { parsePlaces, placesIntentChanges } = await import('@/features/places/voice')
    const i = parsePlaces('add this place to my Goa trip')
    expect(i).toEqual({ intent: 'add_place_to_trip', trip: 'goa' })
    // it changes data, so Bubbles proposes it instead of running it
    expect(placesIntentChanges(i!)).toBe(true)
    expect(parsePlaces('add milk to my list')).toBeNull()
    expect(parsePlaces('open places to visit')).toEqual({ intent: 'open_places' })
  })
})
