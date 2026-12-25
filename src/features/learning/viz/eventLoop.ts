/**
 * JavaScript event loop, simulated step by step: call stack, Web APIs (timers), the microtask
 * queue, the task (macrotask) queue and the console. A small interpreter runs a program made of
 * the operations that matter for ordering:
 *
 *   log(text)                         console.log
 *   timeout(ms, body)                 setTimeout(() => { body }, ms)
 *   then(body)                        Promise.resolve().then(() => { body })
 *   micro(body)                       queueMicrotask(() => { body })
 *   call(name, body)                  a synchronous function call
 *
 * Semantics (HTML event loop): the script is the first task. When the stack empties, every
 * microtask runs, including ones queued meanwhile, before the next task. Timers wait in the Web
 * APIs; when the clock reaches a timer's time it moves to the task queue (earlier time first,
 * equal times in the order they were set). Then the loop takes the oldest task. `toSource`
 * prints the same program as real JavaScript; the tests run that source in Node and require the
 * same console order for every example and many random delays. Not modelled: rendering steps,
 * the 4 ms clamp after 5 nested timers, async/await (a later lesson).
 */
import type { Part, SimMeta, Step } from './types'

export type Op =
  | { k: 'log'; text: string }
  | { k: 'timeout'; ms: number | { param: string }; body: Op[]; label?: string }
  | { k: 'then'; body: Op[]; label?: string }
  | { k: 'micro'; body: Op[]; label?: string }
  | { k: 'call'; name: string; body: Op[] }

export interface Frame {
  id: number
  label: string
}
export interface Pending {
  id: number
  label: string
  /** clock time it is due (timers) */
  at?: number
}
export interface LoopState {
  stack: Frame[]
  webapis: Pending[]
  micro: Pending[]
  tasks: Pending[]
  console: string[]
  clock: number
  phase: 'script' | 'microtasks' | 'task' | 'timers' | 'done'
}

export const PARTS: Part[] = [
  { id: 'stack', label: 'Call stack', explain: 'The functions running right now, newest on top. JavaScript runs one thing at a time: only the top frame executes, and nothing else can run until the stack is empty.' },
  { id: 'webapis', label: 'Web APIs', explain: 'Work the browser (or Node) does outside JavaScript, such as timers. setTimeout hands its callback here and returns at once; the callback waits until its time is up.' },
  { id: 'micro', label: 'Microtask queue', explain: 'Callbacks from promises (then, catch, finally) and queueMicrotask. Whenever the stack empties, every microtask runs, including ones added meanwhile, before anything else.' },
  { id: 'tasks', label: 'Task queue', explain: 'Callbacks whose timer is done (and events, messages). The event loop takes one task at a time, only when the stack is empty and the microtask queue is drained.' },
  { id: 'loop', label: 'Event loop', explain: 'The scheduler: run a task to completion, drain the microtasks, then take the next task. A timer of 0 ms still waits for the current task and all microtasks.' },
  { id: 'console', label: 'Console', explain: 'What the program printed, in the order it really happens.' },
]

/* ---- the program as source ---- */
interface Line {
  text: string
  /** the op that starts on this line */
  op?: Op
}
const ms = (m: Op & { k: 'timeout' }, params: Record<string, number>) => (typeof m.ms === 'number' ? m.ms : params[m.ms.param] ?? 0)

function lines(ops: Op[], params: Record<string, number>, depth = 0, out: Line[] = []): Line[] {
  const pad = '  '.repeat(depth)
  for (const op of ops) {
    if (op.k === 'log') out.push({ text: `${pad}console.log(${JSON.stringify(op.text)})`, op })
    else if (op.k === 'call') {
      out.push({ text: `${pad}function ${op.name}() {` })
      lines(op.body, params, depth + 1, out)
      out.push({ text: `${pad}}` })
      out.push({ text: `${pad}${op.name}()`, op })
    } else {
      const head = op.k === 'timeout' ? 'setTimeout(() => {' : op.k === 'then' ? 'Promise.resolve().then(() => {' : 'queueMicrotask(() => {'
      out.push({ text: `${pad}${head}`, op })
      lines(op.body, params, depth + 1, out)
      out.push({ text: `${pad}}${op.k === 'timeout' ? `, ${ms(op, params)})` : ')'}` })
    }
  }
  return out
}
export const toSource = (ops: Op[], params: Record<string, number> = {}) => lines(ops, params).map((l) => l.text).join('\n')
/** the 1-based line where an op starts; bodies of a call start inside its declaration */
function lineMap(ops: Op[], params: Record<string, number>): Map<Op, number> {
  const m = new Map<Op, number>()
  lines(ops, params).forEach((l, i) => l.op && m.set(l.op, i + 1))
  return m
}

/* ---- the interpreter ---- */
export function simulate(ops: Op[], params: Record<string, number> = {}): Step<LoopState>[] {
  const at = lineMap(ops, params)
  const lineOf = (op: Op) => at.get(op) ?? null
  const st: LoopState = { stack: [], webapis: [], micro: [], tasks: [], console: [], clock: 0, phase: 'script' }
  const steps: Step<LoopState>[] = []
  let fid = 0
  let pid = 0
  const bodies = new Map<number, Op[]>()
  const snap = (line: number | null, note: string, active: string[]) =>
    steps.push({ state: structuredClone(st), line, note, active })
  const timerOrder: { p: Pending; seq: number }[] = []
  let seq = 0
  const MAX = 2000

  const run = (body: Op[]) => {
    for (const op of body) {
      if (steps.length > MAX) throw new Error('program too long to show')
      const line = lineOf(op)
      if (op.k === 'log') {
        st.stack.push({ id: ++fid, label: `console.log(${JSON.stringify(op.text)})` })
        snap(line, `console.log runs on top of the stack.`, ['stack'])
        st.console.push(op.text)
        st.stack.pop()
        snap(line, `It prints "${op.text}" and returns.`, ['console'])
      } else if (op.k === 'call') {
        st.stack.push({ id: ++fid, label: `${op.name}()` })
        snap(line, `${op.name}() is called: a new frame goes on the stack.`, ['stack'])
        run(op.body)
        st.stack.pop()
        snap(line, `${op.name}() returns: its frame leaves the stack.`, ['stack'])
      } else if (op.k === 'timeout') {
        const m = ms(op, params)
        const label = op.label ?? `timer ${m} ms`
        st.stack.push({ id: ++fid, label: `setTimeout(…, ${m})` })
        snap(line, 'setTimeout is called.', ['stack'])
        const p: Pending = { id: ++pid, label, at: st.clock + m }
        bodies.set(p.id, op.body)
        st.webapis.push(p)
        timerOrder.push({ p, seq: ++seq })
        st.stack.pop()
        snap(line, `The timer starts in the Web APIs (due at ${p.at} ms) and setTimeout returns at once.`, ['webapis'])
      } else {
        const label = op.label ?? (op.k === 'then' ? 'then callback' : 'microtask')
        st.stack.push({ id: ++fid, label: op.k === 'then' ? 'Promise.resolve().then(…)' : 'queueMicrotask(…)' })
        snap(line, op.k === 'then' ? 'then is called on a promise that is already resolved.' : 'queueMicrotask is called.', ['stack'])
        const p: Pending = { id: ++pid, label }
        bodies.set(p.id, op.body)
        st.micro.push(p)
        st.stack.pop()
        snap(line, 'Its callback joins the microtask queue; it can only run once the stack is empty.', ['micro'])
      }
    }
  }
  const runCallback = (p: Pending, kind: 'micro' | 'task') => {
    st.stack.push({ id: ++fid, label: p.label })
    snap(null, kind === 'micro' ? `The microtask "${p.label}" runs.` : `The event loop runs the task "${p.label}".`, ['stack', 'loop'])
    run(bodies.get(p.id) ?? [])
    st.stack.pop()
    snap(null, `"${p.label}" finishes; the stack is empty again.`, ['stack'])
  }
  const drain = () => {
    if (!st.micro.length) return
    st.phase = 'microtasks'
    snap(null, 'The stack is empty, so the event loop drains the microtask queue first.', ['loop', 'micro'])
    while (st.micro.length) runCallback(st.micro.shift()!, 'micro')
  }

  st.stack.push({ id: ++fid, label: '(script)' })
  snap(null, 'The script starts: it is the first task, running on the call stack.', ['stack'])
  run(ops)
  st.stack.pop()
  snap(null, 'The script has finished: the call stack is empty.', ['stack', 'loop'])
  drain()
  for (let guard = 0; guard < 500; guard++) {
    if (!st.tasks.length) {
      if (!st.webapis.length) break
      // the clock moves to the next timer; every timer due by then moves to the task queue
      const next = Math.min(...st.webapis.map((w) => w.at ?? 0))
      st.phase = 'timers'
      st.clock = Math.max(st.clock, next)
      const due = timerOrder.filter((t) => st.webapis.includes(t.p) && (t.p.at ?? 0) <= st.clock).sort((a, b) => (a.p.at ?? 0) - (b.p.at ?? 0) || a.seq - b.seq)
      for (const d of due) {
        st.webapis.splice(st.webapis.indexOf(d.p), 1)
        st.tasks.push(d.p)
      }
      snap(null, `At ${st.clock} ms ${due.length === 1 ? `"${due[0].p.label}" is done; its callback moves` : `${due.length} timers are done; their callbacks move`} to the task queue.`, ['webapis', 'tasks'])
      continue
    }
    st.phase = 'task'
    const t = st.tasks.shift()!
    snap(null, `The stack is empty and no microtasks wait, so the event loop takes the oldest task: "${t.label}".`, ['loop', 'tasks'])
    runCallback(t, 'task')
    drain()
  }
  st.phase = 'done'
  snap(null, 'Nothing is left to run.', ['console'])
  return steps
}

/* ---- example programs ---- */
export interface LoopProgram {
  id: string
  title: string
  ops: Op[]
  params: { key: string; label: string; min: number; max: number; step: number; value: number }[]
  question: string
}
export const PROGRAMS: LoopProgram[] = [
  {
    id: 'basics',
    title: 'Timer vs promise',
    question: 'In what order do A, B, C and D print?',
    params: [{ key: 't', label: 'setTimeout delay', min: 0, max: 100, step: 10, value: 0 }],
    ops: [{ k: 'log', text: 'A' }, { k: 'timeout', ms: { param: 't' }, body: [{ k: 'log', text: 'B' }], label: 'timer → B' }, { k: 'then', body: [{ k: 'log', text: 'C' }], label: 'then → C' }, { k: 'log', text: 'D' }],
  },
  {
    id: 'delays',
    title: 'Two timers',
    question: 'Change the delays: which timer prints first, and why does "sync" always win?',
    params: [
      { key: 'a', label: 'slow timer', min: 0, max: 200, step: 10, value: 100 },
      { key: 'b', label: 'fast timer', min: 0, max: 200, step: 10, value: 20 },
    ],
    ops: [{ k: 'timeout', ms: { param: 'a' }, body: [{ k: 'log', text: 'slow' }], label: 'timer → slow' }, { k: 'timeout', ms: { param: 'b' }, body: [{ k: 'log', text: 'fast' }], label: 'timer → fast' }, { k: 'log', text: 'sync' }],
  },
  {
    id: 'nested',
    title: 'Promises inside timers',
    question: 'Does "P in T1" print before or after "T2"?',
    params: [],
    ops: [
      { k: 'timeout', ms: 0, body: [{ k: 'log', text: 'T1' }, { k: 'then', body: [{ k: 'log', text: 'P in T1' }], label: 'then → P in T1' }], label: 'timer → T1' },
      { k: 'timeout', ms: 0, body: [{ k: 'log', text: 'T2' }], label: 'timer → T2' },
      { k: 'then', body: [{ k: 'log', text: 'P1' }, { k: 'timeout', ms: 0, body: [{ k: 'log', text: 'T3' }], label: 'timer → T3' }], label: 'then → P1' },
      { k: 'log', text: 'start' },
    ],
  },
  {
    id: 'chain',
    title: 'Microtasks queue microtasks',
    question: 'A microtask adds another microtask. Does the timer get a turn in between?',
    params: [],
    ops: [
      { k: 'timeout', ms: 0, body: [{ k: 'log', text: 'timeout' }], label: 'timer → timeout' },
      { k: 'micro', body: [{ k: 'log', text: 'm1' }, { k: 'micro', body: [{ k: 'log', text: 'm2' }], label: 'microtask → m2' }], label: 'microtask → m1' },
      { k: 'call', name: 'work', body: [{ k: 'log', text: 'work' }] },
    ],
  },
]

export const META: SimMeta = {
  id: 'event-loop',
  title: 'JavaScript event loop',
  concept: 'javascript.async.event-loop',
  language: 'javascript',
  summary: 'How JavaScript runs one thing at a time yet handles timers and promises: the call stack, Web APIs, the microtask queue, the task queue and the event loop.',
  parts: PARTS,
}
