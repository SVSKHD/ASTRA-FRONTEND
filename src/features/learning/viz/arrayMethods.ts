/**
 * JavaScript array methods, element by element: the callback is called with each value (and
 * index), its result decides what goes into the output, and find / findIndex / some / every stop
 * early. The callbacks are real functions run on the real values; the tests require the final
 * output to equal what Array.prototype returns for every method, callback and input.
 */
import type { Part, SimMeta, Step } from './types'

export type Method = 'map' | 'filter' | 'reduce' | 'find' | 'findIndex' | 'some' | 'every' | 'flatMap'
export interface Callback {
  id: string
  src: string
  fn: (...a: number[]) => unknown
}
export const CALLBACKS: Record<Method, Callback[]> = {
  map: [{ id: 'double', src: 'x => x * 2', fn: (x) => x * 2 }, { id: 'square', src: 'x => x * x', fn: (x) => x * x }, { id: 'index', src: '(x, i) => x + i', fn: (x, i) => x + i }],
  filter: [{ id: 'even', src: 'x => x % 2 === 0', fn: (x) => x % 2 === 0 }, { id: 'big', src: 'x => x > 3', fn: (x) => x > 3 }],
  reduce: [{ id: 'sum', src: '(acc, x) => acc + x', fn: (acc, x) => acc + x }, { id: 'max', src: '(acc, x) => Math.max(acc, x)', fn: (acc, x) => Math.max(acc, x) }],
  find: [{ id: 'gt3', src: 'x => x > 3', fn: (x) => x > 3 }, { id: 'even', src: 'x => x % 2 === 0', fn: (x) => x % 2 === 0 }],
  findIndex: [{ id: 'gt3', src: 'x => x > 3', fn: (x) => x > 3 }, { id: 'neg', src: 'x => x < 0', fn: (x) => x < 0 }],
  some: [{ id: 'gt3', src: 'x => x > 3', fn: (x) => x > 3 }, { id: 'neg', src: 'x => x < 0', fn: (x) => x < 0 }],
  every: [{ id: 'pos', src: 'x => x > 0', fn: (x) => x > 0 }, { id: 'lt5', src: 'x => x < 5', fn: (x) => x < 5 }],
  flatMap: [{ id: 'pair', src: 'x => [x, x * 10]', fn: (x) => [x, x * 10] }, { id: 'evensTwice', src: 'x => x % 2 === 0 ? [x, x] : []', fn: (x) => (x % 2 === 0 ? [x, x] : []) }],
}
export const METHODS: Method[] = ['map', 'filter', 'reduce', 'find', 'findIndex', 'some', 'every', 'flatMap']

export interface ArrayState {
  input: number[]
  /** index being visited (null before and after) */
  i: number | null
  /** what the callback returned for this element */
  ret: string | null
  output: unknown[]
  acc: number | null
  /** the final value of the call, once known */
  result: string | null
  visited: number[]
  stopped: boolean
}

export const PARTS: Part[] = [
  { id: 'input', label: 'Input array', explain: 'The array the method is called on. It is never changed: every one of these methods leaves it as it was.' },
  { id: 'callback', label: 'Callback', explain: 'The function you pass in. The method calls it once per element (value, index, array) and uses what it returns.' },
  { id: 'output', label: 'Result', explain: 'What the method gives back: a new array (map, filter, flatMap), one value (reduce, find, findIndex) or a boolean (some, every).' },
  { id: 'acc', label: 'Accumulator', explain: 'reduce only: the running value. It starts as the initial value and becomes whatever the callback returns for each element.' },
]

const show = (v: unknown) => (Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' ? JSON.stringify(v) : String(v))

export function source(method: Method, cb: Callback, input: number[], init: number) {
  const arr = `[${input.join(', ')}]`
  return [`const values = ${arr}`, method === 'reduce' ? `const result = values.reduce(${cb.src}, ${init})` : `const result = values.${method}(${cb.src})`, 'console.log(result)'].join('\n')
}

export function simulate(method: Method, cb: Callback, input: number[], init = 0): Step<ArrayState>[] {
  const st: ArrayState = { input: [...input], i: null, ret: null, output: [], acc: method === 'reduce' ? init : null, result: null, visited: [], stopped: false }
  const steps: Step<ArrayState>[] = []
  const snap = (line: number | null, note: string, active: string[]) => steps.push({ state: structuredClone(st), line, note, active })
  snap(1, `values holds ${input.length} numbers.`, ['input'])
  snap(2, method === 'reduce' ? `reduce starts with the accumulator at ${init}.` : `${method} will call the callback for each element, in order.`, method === 'reduce' ? ['acc', 'callback'] : ['callback'])
  for (let i = 0; i < input.length; i++) {
    const x = input[i]
    st.i = i
    st.visited.push(i)
    const r = method === 'reduce' ? cb.fn(st.acc as number, x, i) : cb.fn(x, i)
    st.ret = show(r)
    if (method === 'map') {
      st.output.push(r)
      snap(2, `callback(${x}) returns ${show(r)}, which becomes element ${i} of the new array.`, ['callback', 'output'])
    } else if (method === 'filter') {
      if (r) st.output.push(x)
      snap(2, `callback(${x}) is ${Boolean(r)}: ${r ? `${x} is kept` : `${x} is left out`}.`, ['callback', 'output'])
    } else if (method === 'flatMap') {
      st.output.push(...(r as unknown[]))
      snap(2, `callback(${x}) returns ${show(r)}; its items are added one level flat.`, ['callback', 'output'])
    } else if (method === 'reduce') {
      const before = st.acc
      st.acc = r as number
      snap(2, `callback(${before}, ${x}) returns ${show(r)}: that is the new accumulator.`, ['callback', 'acc'])
    } else {
      const truthy = Boolean(r)
      const stop = method === 'every' ? !truthy : truthy
      snap(2, `callback(${x}) is ${truthy}${stop ? ', so the search stops here' : ''}.`, ['callback'])
      if (stop) {
        st.stopped = true
        st.result = method === 'find' ? show(x) : method === 'findIndex' ? String(i) : String(method === 'some')
        break
      }
    }
  }
  st.i = null
  st.ret = null
  if (st.result === null) {
    st.result =
      method === 'map' || method === 'filter' || method === 'flatMap' ? show(st.output)
      : method === 'reduce' ? show(st.acc)
      : method === 'find' ? 'undefined'
      : method === 'findIndex' ? '-1'
      : String(method === 'every')
  }
  const skipped = input.length - st.visited.length
  snap(3, `The result is ${st.result}.${skipped ? ` ${skipped} element${skipped === 1 ? ' was' : 's were'} never visited.` : ''} values is unchanged.`, ['output', 'input'])
  return steps
}

/** what the real method returns, shown the same way */
export function realResult(method: Method, cb: Callback, input: number[], init = 0): string {
  const a = [...input] as number[]
  const f = cb.fn as (...x: unknown[]) => never
  const r =
    method === 'reduce' ? a.reduce((acc, x, i) => f(acc, x, i), init)
    : method === 'flatMap' ? a.flatMap((x, i) => f(x, i))
    : (a[method] as (fn: (x: number, i: number) => unknown) => unknown)((x, i) => f(x, i))
  return show(r)
}

export const META: SimMeta = {
  id: 'array-methods',
  title: 'Array methods',
  concept: 'javascript.arrays.methods',
  language: 'javascript',
  summary: 'map, filter, reduce, find, findIndex, some, every and flatMap, one element at a time: what the callback receives, what it returns, and when the method stops.',
  parts: PARTS,
}
