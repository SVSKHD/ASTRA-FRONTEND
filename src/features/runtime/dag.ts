/**
 * Step DAG layout, pure and deterministic. Levels run top to bottom; steps on the same level have
 * no dependency on each other and may run in parallel, so they sit side by side. Steps on
 * different levels run in sequence.
 *
 * Input is only what Aureon sent: the run's steps and edges, and optionally the compiled plan's
 * `levels` (GET …/graph). Nothing is invented: an edge to a key that is not a step is dropped.
 */
import type { RuntimeEdge, RuntimeStep } from '@/services/runtime.types'

export const NODE_W = 184
export const NODE_H = 60
export const GAP_X = 14
export const GAP_Y = 46
export const PAD = 20

export interface DagNode {
  step: RuntimeStep
  level: number
  /** position within its level */
  col: number
  x: number
  y: number
  /** an expanded foreach iteration, drawn beside its parent */
  iteration: boolean
}
export interface DagEdge {
  from: string
  to: string
  d: string
}
export interface DagLayout {
  /** step keys per level, parallel groups */
  levels: string[][]
  nodes: DagNode[]
  edges: DagEdge[]
  width: number
  height: number
  /** true when the edges Aureon sent are not acyclic (never expected; shown as a warning) */
  cyclic: boolean
  /** where the levels came from */
  source: 'plan' | 'edges'
}

/** Longest-path levels from dependencies (Kahn). Leftovers (a cycle) go to one extra level. */
export function computeLevels(keys: string[], deps: Map<string, Set<string>>): { levels: string[][]; cyclic: boolean } {
  const level = new Map<string, number>()
  const indeg = new Map(keys.map((k) => [k, deps.get(k)?.size ?? 0]))
  const children = new Map<string, string[]>(keys.map((k) => [k, []]))
  for (const k of keys) for (const d of deps.get(k) ?? []) children.get(d)!.push(k)
  const queue = keys.filter((k) => indeg.get(k) === 0)
  queue.forEach((k) => level.set(k, 0))
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i]
    for (const c of children.get(k)!) {
      level.set(c, Math.max(level.get(c) ?? 0, level.get(k)! + 1))
      indeg.set(c, indeg.get(c)! - 1)
      if (indeg.get(c) === 0) queue.push(c)
    }
  }
  const done = new Set(queue)
  const max = Math.max(-1, ...queue.map((k) => level.get(k)!))
  const cyclic = done.size < keys.length
  const out: string[][] = Array.from({ length: max + 1 + (cyclic ? 1 : 0) }, () => [])
  for (const k of keys) {
    if (done.has(k)) out[level.get(k)!].push(k)
    else out[out.length - 1].push(k)
  }
  return { levels: out.filter((l) => l.length), cyclic }
}

/** Plan levels are used only when they name every top-level step exactly once. */
function planLevels(planned: string[][] | null | undefined, keys: string[]): string[][] | null {
  if (!planned?.length) return null
  const want = new Set(keys)
  const seen = new Set<string>()
  const out = planned.map((l) => l.filter((k) => want.has(k)))
  for (const l of out) for (const k of l) {
    if (seen.has(k)) return null
    seen.add(k)
  }
  return seen.size === want.size ? out.filter((l) => l.length) : null
}

export function layoutDag(steps: RuntimeStep[], edges: RuntimeEdge[], planned?: string[][] | null): DagLayout {
  const top = steps.filter((s) => !s.parent_key)
  const keys = top.map((s) => s.key)
  const known = new Set(keys)
  const deps = new Map<string, Set<string>>(keys.map((k) => [k, new Set<string>()]))
  for (const s of top) for (const d of s.depends_on ?? []) if (known.has(d) && d !== s.key) deps.get(s.key)!.add(d)
  for (const e of edges) if (known.has(e.from) && known.has(e.to) && e.from !== e.to) deps.get(e.to)!.add(e.from)

  const fromPlan = planLevels(planned, keys)
  const { levels: topLevels, cyclic } = fromPlan ? { levels: fromPlan, cyclic: false } : computeLevels(keys, deps)

  // iterations sit beside their parent, in iteration order
  const kids = new Map<string, RuntimeStep[]>()
  for (const s of steps) if (s.parent_key) kids.set(s.parent_key, [...(kids.get(s.parent_key) ?? []), s])
  for (const l of kids.values()) l.sort((a, b) => (a.iteration_index ?? 0) - (b.iteration_index ?? 0))
  const orphans = steps.filter((s) => s.parent_key && !known.has(s.parent_key))

  const byKey = new Map(steps.map((s) => [s.key, s]))
  const rows: { step: RuntimeStep; iteration: boolean }[][] = topLevels.map((l) =>
    l.flatMap((k) => [{ step: byKey.get(k)!, iteration: false }, ...(kids.get(k) ?? []).map((c) => ({ step: c, iteration: true }))]),
  )
  if (orphans.length) rows.push(orphans.map((s) => ({ step: s, iteration: true })))

  const widest = Math.max(0, ...rows.map((r) => r.length))
  const rowW = (n: number) => n * NODE_W + Math.max(0, n - 1) * GAP_X
  const width = PAD * 2 + rowW(widest)
  const nodes: DagNode[] = []
  rows.forEach((r, level) => {
    const off = PAD + (rowW(widest) - rowW(r.length)) / 2
    r.forEach((n, col) => nodes.push({ step: n.step, iteration: n.iteration, level, col, x: off + col * (NODE_W + GAP_X), y: PAD + level * (NODE_H + GAP_Y) }))
  })
  const height = rows.length ? PAD * 2 + rows.length * NODE_H + (rows.length - 1) * GAP_Y : 0

  const pos = new Map(nodes.map((n) => [n.step.key, n]))
  const out: DagEdge[] = []
  for (const [to, fs] of deps)
    for (const from of fs) {
      const a = pos.get(from)!
      const b = pos.get(to)!
      const x1 = a.x + NODE_W / 2
      const y1 = a.y + NODE_H
      const x2 = b.x + NODE_W / 2
      const y2 = b.y
      const my = (y1 + y2) / 2
      out.push({ from, to, d: `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}` })
    }
  out.sort((p, q) => (p.from + '>' + p.to).localeCompare(q.from + '>' + q.to))

  return {
    levels: rows.map((r) => r.map((n) => n.step.key)),
    nodes,
    edges: out,
    width,
    height,
    cyclic,
    source: fromPlan ? 'plan' : 'edges',
  }
}
