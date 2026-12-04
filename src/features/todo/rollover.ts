/** Carry-over: open tasks scheduled before today that weren't kept on their day. */
import { TODAY, addDays, fmtDate, fmtDuration, nowStamp } from '@/lib/date'
import { useWorkspace } from '@/stores/workspace'
import type { Task } from '@/types'

export const pendingTasks = (tasks: Task[]) => tasks.filter((t) => !t.done && t.scheduled < TODAY && t.keep !== TODAY)
/** Signature of the current carry-over set; the prompt is not shown again for the same set. */
export const rolloverSig = (tasks: Task[]) => pendingTasks(tasks).map((t) => t.id).sort().join(',')

export type RollAction = 'today' | 'tomorrow' | 'sel' | 'date' | 'keep'
export interface RollChoice {
  on: boolean
  act: RollAction
  date: string
}

/** Bubbles' suggestion for a carried-over task. */
export function suggestRoll(t: Task): { act: 'today' | 'tomorrow' | 'date'; date?: string; why: string } {
  if (t.rollovers.length) return { act: 'date', date: addDays(TODAY, 3), why: `already rolled ${t.rollovers.length}×, pick a realistic date` }
  if (t.dur >= 60) return { act: 'tomorrow', why: `${fmtDuration(t.dur)} of work and today is full` }
  return { act: 'today', why: 'short task, fits today' }
}
export const suggestionLabel = (s: ReturnType<typeof suggestRoll>) =>
  'Bubbles: ' + { today: 'Today', tomorrow: 'Tomorrow', date: fmtDate(addDays(TODAY, 3)) }[s.act] + ', ' + s.why

/** Apply one carry-over choice. Start dates are kept; the move is logged. */
export function applyRoll(t: Task, o: RollChoice, selDate: string) {
  const ws = useWorkspace()
  if (o.act === 'keep') {
    ws.updTask(t.id, { keep: TODAY })
    ws.addLog('task_rolled', t.title, { k: 'task', id: t.id }, 'Kept on ' + fmtDate(t.scheduled))
    return
  }
  const to = o.act === 'today' ? TODAY : o.act === 'tomorrow' ? addDays(TODAY, 1) : o.act === 'sel' ? selDate : o.date
  ws.updTask(t.id, { scheduled: to, rollovers: [...t.rollovers, { from: t.scheduled, to, at: nowStamp() }] })
  ws.addLog('task_rolled', t.title, { k: 'task', id: t.id }, fmtDate(t.scheduled) + ' → ' + fmtDate(to))
}

export function markRolloverSeen(tasks: Task[]) {
  try {
    localStorage.setItem('pw-roll-sig', rolloverSig(tasks))
  } catch {
    /* storage blocked */
  }
}
export function rolloverSeen(tasks: Task[]) {
  try {
    return localStorage.getItem('pw-roll-sig') === rolloverSig(tasks)
  } catch {
    return false
  }
}
