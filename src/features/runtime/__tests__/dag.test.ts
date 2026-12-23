/** DAG layout: levels, parallel grouping, plan levels, iterations and cycle handling. */
import type { RuntimeEdge, RuntimeStep } from '@/services/runtime.types'
import { GAP_X, layoutDag, NODE_W } from '../dag'

function step(key: string, depends_on: string[] = [], extra: Partial<RuntimeStep> = {}): RuntimeStep {
  return {
    id: crypto.randomUUID(), key, name: key, status: 'pending', skip_reason: null, parent_key: null, iteration_index: null,
    depends_on, trigger_rule: 'all_success', condition: null, plugin_id: null, plugin_version: null, isolation: null, python_only: null,
    attempt: null, max_attempts: null, error_code: null, execution_id: null, approval_request_id: null, artifact_refs: null,
    ready_at: null, started_at: null, finished_at: null, queue_ms: null, duration_ms: null, cpu_ms: null, peak_memory_bytes: null,
    resource_source: null, checkpoint_seq: null, ...extra,
  }
}
const edgesOf = (steps: RuntimeStep[]): RuntimeEdge[] => steps.flatMap((s) => s.depends_on.map((d) => ({ from: d, to: s.key })))

describe('layoutDag', () => {
  it('a diamond: one root, two parallel steps, one join', () => {
    const steps = [step('ingest'), step('left', ['ingest']), step('right', ['ingest']), step('join', ['left', 'right'])]
    const l = layoutDag(steps, edgesOf(steps))
    expect(l.levels).toEqual([['ingest'], ['left', 'right'], ['join']])
    expect(l.cyclic).toBe(false)
    expect(l.source).toBe('edges')
    expect(l.edges.map((e) => `${e.from}>${e.to}`)).toEqual(['ingest>left', 'ingest>right', 'left>join', 'right>join'])
    const left = l.nodes.find((n) => n.step.key === 'left')!
    const right = l.nodes.find((n) => n.step.key === 'right')!
    // parallel: same row, side by side
    expect(left.y).toBe(right.y)
    expect(right.x - left.x).toBe(NODE_W + GAP_X)
    // sequence: each level below the previous
    const ys = ['ingest', 'left', 'join'].map((k) => l.nodes.find((n) => n.step.key === k)!.y)
    expect(ys[0]).toBeLessThan(ys[1])
    expect(ys[1]).toBeLessThan(ys[2])
  })

  it('a chain is purely sequential; a level is the longest path from a root', () => {
    const steps = [step('a'), step('b', ['a']), step('c', ['b']), step('d', ['a', 'c'])]
    expect(layoutDag(steps, edgesOf(steps)).levels).toEqual([['a'], ['b'], ['c'], ['d']])
  })

  it('uses depends_on even when edges are missing, and drops edges to unknown keys', () => {
    const steps = [step('a'), step('b', ['a'])]
    const l = layoutDag(steps, [{ from: 'ghost', to: 'b' }])
    expect(l.levels).toEqual([['a'], ['b']])
    expect(l.edges.map((e) => e.from)).toEqual(['a'])
  })

  it('prefers the compiled plan levels when they cover every step exactly once', () => {
    const steps = [step('a'), step('b'), step('c', ['a'])]
    expect(layoutDag(steps, edgesOf(steps), [['a', 'b'], ['c']]).source).toBe('plan')
    expect(layoutDag(steps, edgesOf(steps), [['b'], ['a'], ['c']]).levels).toEqual([['b'], ['a'], ['c']])
    // incomplete or duplicated plans are ignored
    expect(layoutDag(steps, edgesOf(steps), [['a']]).source).toBe('edges')
    expect(layoutDag(steps, edgesOf(steps), [['a', 'b'], ['a', 'c']]).source).toBe('edges')
  })

  it('draws foreach iterations beside their parent, in iteration order', () => {
    const steps = [
      step('split'),
      step('work', ['split']),
      step('work__1', [], { parent_key: 'work', iteration_index: 1 }),
      step('work__0', [], { parent_key: 'work', iteration_index: 0 }),
      step('done', ['work']),
    ]
    const l = layoutDag(steps, edgesOf(steps))
    expect(l.levels).toEqual([['split'], ['work', 'work__0', 'work__1'], ['done']])
    expect(l.nodes.filter((n) => n.iteration).map((n) => n.step.key)).toEqual(['work__0', 'work__1'])
  })

  it('a cycle (never expected from Aureon) is flagged and its steps still drawn', () => {
    const steps = [step('a'), step('b', ['a', 'c']), step('c', ['b'])]
    const l = layoutDag(steps, edgesOf(steps))
    expect(l.cyclic).toBe(true)
    expect(l.levels).toEqual([['a'], ['b', 'c']])
    expect(l.nodes).toHaveLength(3)
  })

  it('no steps: an empty layout', () => {
    const l = layoutDag([], [])
    expect(l.levels).toEqual([])
    expect(l.nodes).toEqual([])
    expect(l.height).toBe(0)
  })
})
