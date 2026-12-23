/**
 * Carry out a fitness voice intent (parsed by voice.ts) on the active workout. Deterministic: the
 * current exercise is the workout cursor; "log 12 reps" fills the reps and, if the weight is
 * already known (typed, planned or last set), logs the set. Returns what was done, in words.
 */
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useFitness } from './store'
import { checkSet, fromKg, planSets, previousFor, toKg } from './engine'
import type { FitnessIntent } from './voice'

export async function runFitnessIntent(i: FitnessIntent): Promise<string> {
  const fit = useFitness()
  const ui = useUi()
  const unit = useSettings().s.fitnessUnit
  await fit.init()
  if (i.intent !== 'start_workout' && i.intent !== 'show_today' && i.intent !== 'show_previous' && !fit.active) {
    ui.setTab('fitness')
    fit.section = 'today'
    return 'No workout is running. Say “start my workout” first.'
  }
  switch (i.intent) {
    case 'start_workout': {
      ui.setTab('fitness')
      const sched = fit.today.find((s) => s.kind === 'workout' && s.status === 'planned') ?? null
      const a = await fit.startWorkout(sched ? { scheduled: sched } : { name: 'Workout' })
      return a ? `Started ${a.session.name}` : 'Couldn’t start the workout'
    }
    case 'show_today':
      ui.setTab('fitness')
      fit.section = fit.active ? 'workout' : 'today'
      return fit.today.length ? 'Here is today’s plan' : 'Nothing is scheduled today'
    case 'show_previous': {
      ui.setTab('fitness')
      if (fit.active) {
        fit.section = 'workout'
        const ref = fit.refAt(fit.workoutRefs[fit.active.state.cursor]?.position ?? 0)
        const prev = ref ? previousFor(fit.active.previous, ref) : []
        return prev.length ? `Last time: ${prev.map((s) => (s.reps ?? '') + (s.weight_kg != null ? ' × ' + fromKg(s.weight_kg, unit) + ' ' + unit : '')).join(', ')}` : 'No previous record of this exercise'
      }
      fit.section = 'history'
      return 'Here is your workout history'
    }
    case 'rest_timer':
      fit.startRest(i.seconds)
      ui.setTab('fitness')
      fit.section = 'workout'
      return `Rest timer: ${i.seconds} seconds`
    case 'pause_workout':
      return (await fit.transition('pause')) ? 'Workout paused' : 'Couldn’t pause'
    case 'resume_workout':
      return (await fit.transition('resume')) ? 'Workout resumed' : 'Couldn’t resume'
    case 'complete_workout':
      return (await fit.transition('complete')) ? 'Workout complete and saved' : 'Not completed yet'
    case 'next_exercise':
      fit.setCursor(fit.active!.state.cursor + 1)
      return `Next: ${fit.nameOf(fit.workoutRefs[fit.active!.state.cursor]?.ref ?? '')}`
    case 'log_reps':
    case 'log_weight':
    case 'log_set': {
      const a = fit.active!
      const w = fit.workoutRefs[a.state.cursor]
      if (!w) return 'Add an exercise first'
      const pos = w.position
      const draft = a.state.draft[String(pos)] ?? {}
      if (i.intent === 'log_weight') {
        const v = i.unit === unit ? i.kg : fromKg(toKg(i.kg, i.unit), unit)
        fit.setDraft(pos, { kg: String(v) })
        return `Weight set to ${v} ${unit}. Say the reps to log the set.`
      }
      const reps = i.reps
      let kg = draft.kg ?? ''
      if (i.intent === 'log_set') kg = String(i.unit === unit ? i.kg : fromKg(toKg(i.kg, i.unit), unit))
      if (kg === '') {
        // the planned weight, else the last set of this exercise, else last time's
        const done = a.sets.filter((s) => s.exercise_position === pos)
        const plan = a.routine ? planSets(a.routine.items.filter((x) => x.position === pos))[done.length] : undefined
        const last = done.at(-1) ?? previousFor(a.previous, w.ref)[done.length]
        const k = plan?.weight_kg ?? last?.weight_kg
        if (k != null) kg = String(fromKg(k, unit))
      }
      const tracking = fit.trackingOf(w.ref)
      const c = checkSet({ reps: String(reps), kg, seconds: draft.seconds ?? '' }, tracking, unit)
      if (!c.ok) {
        fit.setDraft(pos, { reps: String(reps) })
        return `${c.error}. Reps noted: ${reps}.`
      }
      await fit.logSet(pos, c)
      return `Logged ${reps} reps${c.weight_kg != null ? ' at ' + fromKg(c.weight_kg, unit) + ' ' + unit : ''} for ${fit.nameOf(w.ref)}`
    }
  }
}
