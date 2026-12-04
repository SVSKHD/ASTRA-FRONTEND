/**
 * Bubbles suggestions on tasks (typos, grammar, duplicates). Ported by the
 * Bubbles feature; these signatures are used by the todo list and approval inbox.
 */
import type { Task } from '@/types'

/** Does Bubbles have a pending suggestion for this task? */
export function aiPending(_t: Task): boolean {
  return false
}
