import { describe, expect, it } from 'vitest'
import { normalise, parseFitness } from '../voice'

describe('fitness voice commands (deterministic)', () => {
  it.each([
    ['Start my workout', { intent: 'start_workout' }],
    ['show today’s exercises', { intent: 'show_today' }],
    ['Log 12 repetitions', { intent: 'log_reps', reps: 12 }],
    ['log twelve reps', { intent: 'log_reps', reps: 12 }],
    ['pannendu reps', { intent: 'log_reps', reps: 12 }],
    ['barah reps', { intent: 'log_reps', reps: 12 }],
    ['Record 20 kg', { intent: 'log_weight', kg: 20, unit: 'kg' }],
    ['record 22.5kg', { intent: 'log_weight', kg: 22.5, unit: 'kg' }],
    ['45 pounds', { intent: 'log_weight', kg: 45, unit: 'lb' }],
    ['12 reps at 20 kilos', { intent: 'log_set', reps: 12, kg: 20, unit: 'kg' }],
    ['twenty five kg for eight reps', { intent: 'log_set', reps: 8, kg: 25, unit: 'kg' }],
    ['Start a 60-second rest timer', { intent: 'rest_timer', seconds: 60 }],
    ['rest for two minutes', { intent: 'rest_timer', seconds: 120 }],
    ['rest 90', { intent: 'rest_timer', seconds: 90 }],
    ['rest one and a half minutes', { intent: 'rest_timer', seconds: 90 }],
    ['show my previous workout', { intent: 'show_previous' }],
    ['what did I do last time', { intent: 'show_previous' }],
    ['Complete my workout', { intent: 'complete_workout' }],
    ['pause the workout', { intent: 'pause_workout' }],
    ['resume', { intent: 'resume_workout' }],
    ['next exercise', { intent: 'next_exercise' }],
  ])('%s', (text, want) => {
    expect(parseFitness(text)).toEqual(want)
  })
  it('returns null for what it can’t read (never guesses)', () => {
    expect(parseFitness('how are you')).toBeNull()
    expect(parseFitness('')).toBeNull()
    expect(parseFitness('rest')).toBeNull()
  })
  it('number words', () => {
    expect(normalise('twenty five')).toBe('25')
    expect(normalise('one hundred kilos')).toBe('100 kilos')
  })
})
