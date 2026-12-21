/**
 * Bubbles already suggests spelling fixes on a task's title and description (its own
 * heuristics, approved in the Bubbles card with acceptEdits / undoAi). The writing assistant
 * leaves those words to Bubbles so the same correction never shows up twice.
 */
import { analyze } from '@/features/bubbles/suggestions'
import { useWorkspace } from '@/stores/workspace'
import type { Suggestion } from './types'

export function bubblesDuplicate(taskId: string, field: 'title' | 'desc') {
  return (s: Suggestion) => {
    const ws = useWorkspace()
    const t = ws.task(taskId)
    if (!t) return false
    const o = s.original.toLowerCase()
    return analyze(t, ws.tasks).ch.some((c) => c.field === field && !c.fn && (c.from.toLowerCase() === o || o.includes(c.from.toLowerCase())))
  }
}
