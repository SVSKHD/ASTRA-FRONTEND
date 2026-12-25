/**
 * What Learning is doing right now, from real calls only: each Aureon request, (later) each AI
 * call, voice capture, sandbox run and test check is one entry with its observable steps. The
 * Thinking Orb shows the latest entry's state; clicking it opens this list (LearnActivityDialog).
 * Nothing here is a guess about model "reasoning": an entry says what was called, why, whether
 * AI was used, how long it took, and — only when the server reports them — provider, model and
 * tokens.
 */
import { computed, reactive } from 'vue'
import type { OrbActivity } from '@/components/ui/ThinkingOrb.vue'

export interface ActivityEntry {
  id: number
  /** short label, e.g. "Load your progress" */
  label: string
  /** why it ran */
  reason: string
  state: OrbActivity
  /** observable steps (request sent, answer received, tests run…) */
  steps: { at: number; text: string }[]
  startedAt: number
  endedAt: number | null
  /** false for deterministic work (Aureon arithmetic, tests): no AI was involved */
  ai: boolean
  provider?: string | null
  model?: string | null
  tokens?: { input: number | null; output: number | null } | null
  error?: string | null
}

const MAX = 40
let seq = 0
export const activity = reactive({ list: [] as ActivityEntry[], flash: null as OrbActivity | null })
let flashTimer: ReturnType<typeof setTimeout> | undefined

export function begin(label: string, o: { reason: string; state?: OrbActivity; ai?: boolean }): ActivityEntry {
  const e = reactive<ActivityEntry>({ id: ++seq, label, reason: o.reason, state: o.state ?? 'processing', steps: [], startedAt: Date.now(), endedAt: null, ai: o.ai ?? false })
  activity.list.unshift(e)
  if (activity.list.length > MAX) activity.list.length = MAX
  return e
}
export function step(e: ActivityEntry, text: string, state?: OrbActivity) {
  e.steps.push({ at: Date.now(), text })
  if (state) e.state = state
}
export function finish(e: ActivityEntry, ok: boolean, error?: string) {
  e.endedAt = Date.now()
  e.state = ok ? 'completed' : 'error'
  e.error = ok ? null : error || 'Failed'
  // the result shows on the orb for a moment (an error a little longer), then it rests
  activity.flash = e.state
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => (activity.flash = null), ok ? 1800 : 6000)
}

/** Runs `work` as one activity entry. */
export async function track<T>(label: string, reason: string, work: (e: ActivityEntry) => Promise<T>, o: { state?: OrbActivity; ai?: boolean } = {}): Promise<T> {
  const e = begin(label, { reason, ...o })
  step(e, 'Request sent to Aureon')
  try {
    const r = await work(e)
    step(e, 'Answer received')
    finish(e, true)
    return r
  } catch (err) {
    finish(e, false, (err as Error).message)
    throw err
  }
}

/** The orb's state: the newest running entry, else the last result for a few seconds, else idle. */
export const orbState = computed<OrbActivity>(() => {
  const running = activity.list.find((e) => e.endedAt === null)
  if (running) return running.state
  return activity.flash ?? 'idle'
})
export const lastEntry = computed(() => activity.list[0] ?? null)
export const fmtMs = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`)
