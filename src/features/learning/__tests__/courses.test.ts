import { describe, expect, it } from 'vitest'
import { HARNESS, harnessDoc, sameOutput, validationJobs, validationResults, type RunJob, type RunOut } from '../courses/runner'
import { gradable } from '../courses/store'
import type { Exercise } from '../courses/types'

// the harness is plain source meant for the sandbox; here it is evaluated in Node to test it
const runAll = new Function(`${HARNESS}; return runAll`)() as (jobs: RunJob[]) => Promise<Record<string, RunOut>>

const ex = (o: Partial<Exercise> & Pick<Exercise, 'id' | 'kind'>): Exercise => ({
  prompt: 'Do it.', language: 'javascript', code: '', solution: '', answer: '', options: [], correct: null, tests: [], explanation: '', compare_language: '', compare_code: '', ...o,
})

describe('sandbox harness', () => {
  it('captures output, formats values as JSON and waits for timers', async () => {
    const r = await runAll([{ id: 'a', kind: 'output', code: "console.log([1, 2].map(x => x * 2)); console.log('s', {a: 1}); setTimeout(() => console.log('later'), 10); Promise.resolve().then(() => console.log('micro'))" }])
    expect(r.a.output).toBe('[2,4]\ns {"a":1}\nmicro\nlater')
    expect(r.a.error).toBeUndefined()
  })
  it('runs tests against the code, a throwing test fails alone', async () => {
    const r = await runAll([{ id: 't', kind: 'tests', code: 'function double(a) { return a.map(x => x * 2) }', tests: ["double([1]).join() === '2'", 'nope()', 'double([]).length === 0'] }])
    expect(r.t.passed).toEqual([true, false, true])
  })
  it('reports a syntax or runtime error and fails every test', async () => {
    const r = await runAll([{ id: 'e', kind: 'tests', code: 'function (', tests: ['true'] }])
    expect(r.e.error).toMatch(/SyntaxError/)
    expect(r.e.passed).toEqual([false])
  })
  it('keeps data from closing the script tag', () => {
    const d = harnessDoc([{ id: 'x', kind: 'output', code: "console.log('</script><b>')" }], 'n1')
    expect(d.match(/<\/script>/g)).toHaveLength(1)
    expect(d).toContain('\\u003c/script>')
  })
})

describe('lesson validation', () => {
  const exs = [
    ex({ id: 'p', kind: 'predict_output', code: "console.log('2,3')", answer: '9,9' }),
    ex({ id: 'f', kind: 'fix_bug', code: 'function d(a){ return a.map(x => { x * 2 }) }', solution: 'function d(a){ return a.map(x => x * 2) }', tests: ["d([1, 2]).join() === '2,4'"] }),
    ex({ id: 'weak', kind: 'fix_bug', code: 'function d(a){ return a }', solution: 'function d(a){ return a.slice() }', tests: ['Array.isArray(d([1]))'] }),
    ex({ id: 'm', kind: 'fill_missing', code: 'console.log([1, 2].___(x => x > 1))', answer: 'filter', solution: 'console.log([1, 2].filter(x => x > 1))' }),
    ex({ id: 'w', kind: 'write_from_memory', solution: 'const sum = (a) => a.reduce((s, x) => s + x, 0)', tests: ['sum([1, 2]) === 3'] }),
  ]
  const ids = exs.map((e) => e.id)
  it('reports real output, and whether tests tell the bug from the fix', async () => {
    const raw = await runAll(validationJobs(exs, ids))
    const res = validationResults(exs, ids, raw)
    expect(res.p).toEqual({ output: '2,3' })
    expect(res.f).toMatchObject({ solution_passed: true, buggy_failed: true })
    expect(res.weak).toMatchObject({ solution_passed: true, buggy_failed: false })
    expect(res.m).toMatchObject({ solution_passed: true })
    expect(res.w).toMatchObject({ solution_passed: true })
  })
  it('a wrong fill-in does not behave like the solution', async () => {
    const bad = [ex({ id: 'm', kind: 'fill_missing', code: 'console.log([1, 2].___(x => x > 1))', answer: 'map', solution: 'console.log([1, 2].filter(x => x > 1))' })]
    const res = validationResults(bad, ['m'], await runAll(validationJobs(bad, ['m'])))
    expect(res.m.solution_passed).toBe(false)
  })
  it('only checked exercises are graded; output comparison ignores trailing spaces', () => {
    expect(gradable(exs[0], { p: { status: 'passed', detail: '' } })).toBe(true)
    expect(gradable(exs[0], { p: { status: 'not_runnable', detail: '' } })).toBe(false)
    expect(gradable(exs[0], {})).toBe(false)
    expect(sameOutput('a  \nb\n', 'a\nb')).toBe(true)
    expect(sameOutput('a\nb', 'a b')).toBe(false)
  })
})

describe('TypeScript in the sandbox', () => {
  it('strips types (nothing type-checked) and runs the result like JavaScript', async () => {
    const { stripTypes } = await import('../courses/runner')
    const { jobs, failed } = await stripTypes([
      { id: 't', kind: 'tests', ts: true, code: 'interface P { x: number }\nfunction sum(ps: P[]): number { return ps.reduce((a: number, p: P) => a + p.x, 0) }', tests: ['sum([{ x: 1 }, { x: 2 }] as P[]) === 3'] },
      { id: 'bad', kind: 'output', ts: true, code: 'const x: = 1' },
      { id: 'js', kind: 'output', code: 'console.log(1)' },
    ])
    expect(failed.bad.error).toMatch(/SyntaxError/)
    expect(jobs.find((j) => j.id === 'js')?.code).toBe('console.log(1)')
    const r = await runAll(jobs)
    expect(r.t.passed).toEqual([true])
  })
})
