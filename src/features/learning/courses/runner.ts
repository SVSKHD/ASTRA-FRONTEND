/**
 * Runs lesson JavaScript in /sandbox.html (an iframe with sandbox="allow-scripts", no
 * same-origin: no Astra cookies, storage, credentials or parent page; CSP with no network).
 * Nothing is ever evaluated in the app itself, and learner code never runs on Aureon. The sandbox
 * policy has no eval, so each job is compiled as an inline script element there.
 *
 * Used twice: to validate a generated lesson before it can be published (the results go to
 * Aureon, which decides what passed), and to check a learner's answer against the lesson's tests.
 *
 * `console.log` prints strings as they are and other values as JSON (`[2,4]`), the same way for
 * the lesson's expected output and for the learner. Timers and promises get 250 ms to settle.
 * Limitation: a synchronous infinite loop is stopped by removing the frame after the time limit,
 * but browsers that keep a sandboxed frame in the app's process may freeze until then.
 */
import type { Exercise, RunResult } from './types'

export interface RunJob {
  id: string
  /** TypeScript: its types are stripped here first (erasable syntax only; nothing is type-checked) */
  ts?: boolean
  /** 'output': run `code`, capture what it prints. 'tests': run `code` + each test expression. */
  kind: 'output' | 'tests'
  code: string
  tests?: string[]
}
export interface RunOut {
  output?: string
  error?: string
  passed?: boolean[]
}

/** The harness, as source: it runs inside the sandbox only (the unit test evaluates it in Node). */
export const HARNESS = String.raw`function compile(body) {
  // the sandbox's CSP allows inline scripts but not eval, so each job becomes a script element
  if (typeof SANDBOX === 'undefined') return new Function('console', body)
  var err = null
  var prev = window.onerror
  window.onerror = function (m) { err = m; return true }
  window.__job = null
  var s = document.createElement('script')
  s.textContent = 'window.__job = function (console) {\n' + body + '\n}'
  document.head.appendChild(s)
  s.remove()
  window.onerror = prev
  if (typeof window.__job !== 'function') {
    var e = new SyntaxError(String(err || 'the code could not be compiled').replace(/^Uncaught /, '').replace(/^SyntaxError: /, ''))
    throw e
  }
  return window.__job
}
async function runAll(jobs) {
  var out = {}
  function fmt(v) {
    if (typeof v === 'string') return v
    if (v === undefined) return 'undefined'
    if (typeof v === 'function') return '[Function]'
    try { var s = JSON.stringify(v); return s === undefined ? String(v) : s } catch (e) { return String(v) }
  }
  for (var i = 0; i < jobs.length; i++) {
    var job = jobs[i]
    var lines = []
    var con = { log: function () { lines.push(Array.prototype.map.call(arguments, fmt).join(' ')) } }
    con.info = con.log; con.warn = con.log; con.error = con.log
    var tests = job.tests || []
    var body = job.code + '\n;return [' + tests.map(function (t) {
      return '(function () { try { return !!(' + t + ') } catch (e) { return false } })()'
    }).join(',') + ']'
    var r = {}
    try {
      var passed = compile(body)(con)
      if (tests.length) r.passed = passed
    } catch (e) {
      r.error = (e && e.name ? e.name + ': ' : '') + (e && e.message ? e.message : String(e))
      if (tests.length) r.passed = tests.map(function () { return false })
    }
    await new Promise(function (res) { setTimeout(res, 250) })
    r.output = lines.join('\n')
    out[job.id] = r
  }
  return out
}`

const TIME_LIMIT_MS = 6000

/** The sandbox document for these jobs (data is JSON with `<` escaped, so it can't close the script). */
export function harnessDoc(jobs: RunJob[], nonce: string): string {
  const data = JSON.stringify(jobs).replace(/</g, '\\u003c')
  const n = JSON.stringify(nonce)
  return `<!doctype html><meta charset="utf-8"><script>var SANDBOX = true
${HARNESS}
runAll(${data}).then(function (r) { parent.postMessage({ type: 'astra-run-result', nonce: ${n}, results: r }, '*') },
  function (e) { parent.postMessage({ type: 'astra-run-result', nonce: ${n}, error: String(e) }, '*') })
</script>`
}

/** TypeScript → JavaScript by removing the types (sucrase, loaded only when needed). Nothing
 * runs here: the result is plain text sent to the sandbox. A syntax error becomes that job's error. */
export async function stripTypes(jobs: RunJob[]): Promise<{ jobs: RunJob[]; failed: Record<string, RunOut> }> {
  if (!jobs.some((j) => j.ts)) return { jobs, failed: {} }
  const { transform } = await import('sucrase')
  const strip = (code: string) => transform(code, { transforms: ['typescript'], disableESTransforms: true, keepUnusedImports: true }).code
  const out: RunJob[] = []
  const failed: Record<string, RunOut> = {}
  for (const j of jobs) {
    if (!j.ts) {
      out.push(j)
      continue
    }
    try {
      out.push({ ...j, ts: false, code: strip(j.code), tests: j.tests?.map((t) => strip(t).trim().replace(/;$/, '')) })
    } catch (e) {
      failed[j.id] = { error: `SyntaxError: ${(e as Error).message}`, output: '', passed: j.tests?.map(() => false) }
    }
  }
  return { jobs: out, failed }
}

/** Runs jobs in a fresh hidden sandbox frame; rejects on timeout or if the sandbox can't load. */
export async function runInSandbox(input: RunJob[]): Promise<Record<string, RunOut>> {
  const { jobs, failed } = await stripTypes(input)
  if (!jobs.length) return failed
  return { ...failed, ...(await runFrame(jobs)) }
}

function runFrame(jobs: RunJob[]): Promise<Record<string, RunOut>> {
  return new Promise((resolve, reject) => {
    const nonce = (globalThis.crypto?.randomUUID?.() ?? String(Math.random())).replace(/-/g, '')
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;pointer-events:none'
    frame.src = `/sandbox.html#origin=${encodeURIComponent(location.origin)}`
    let ready = false
    const done = (fn: () => void) => {
      clearTimeout(timer)
      window.removeEventListener('message', onMsg)
      frame.remove()
      fn()
    }
    const timer = setTimeout(
      () => done(() => reject(new Error(ready ? 'The code did not finish within 6 s (an endless loop?)' : 'The code sandbox couldn’t load on this server (/sandbox.html).'))),
      TIME_LIMIT_MS,
    )
    function onMsg(e: MessageEvent) {
      if (e.source !== frame.contentWindow) return
      const d = e.data as { type?: string; nonce?: string; results?: Record<string, RunOut>; error?: string }
      if (d?.type === 'astra-sandbox-ready' && !ready) {
        ready = true
        frame.contentWindow?.postMessage({ type: 'astra-render', doc: harnessDoc(jobs, nonce) }, '*')
      } else if (d?.type === 'astra-run-result' && d.nonce === nonce) {
        done(() => (d.results ? resolve(d.results) : reject(new Error(d.error || 'The sandbox failed'))))
      }
    }
    window.addEventListener('message', onMsg)
    document.body.appendChild(frame)
  })
}

export const isTs = (language: string) => ['typescript', 'ts'].includes(language.trim().toLowerCase())

const norm = (s: string) =>
  s
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim()
export const sameOutput = (a: string, b: string) => norm(a) === norm(b)

/** The jobs that validate a lesson's runnable exercises (ids from Aureon's `needs_run` checks). */
export function validationJobs(exercises: Exercise[], ids: string[]): RunJob[] {
  const jobs: RunJob[] = []
  for (const e of exercises.filter((x) => ids.includes(x.id))) {
    const ts = isTs(e.language)
    if (e.kind === 'predict_output') jobs.push({ id: `${e.id}::out`, kind: 'output', code: e.code, ts })
    else if (e.kind === 'fix_bug') {
      jobs.push({ id: `${e.id}::sol`, kind: 'tests', code: e.solution, tests: e.tests, ts })
      jobs.push({ id: `${e.id}::bug`, kind: 'tests', code: e.code, tests: e.tests, ts })
    } else if (e.kind === 'write_from_memory') jobs.push({ id: `${e.id}::sol`, kind: 'tests', code: e.solution, tests: e.tests, ts })
    else if (e.kind === 'fill_missing') {
      jobs.push({ id: `${e.id}::fill`, kind: e.tests.length ? 'tests' : 'output', code: e.code.replace('___', e.answer), tests: e.tests, ts })
      if (e.solution) jobs.push({ id: `${e.id}::out`, kind: 'output', code: e.solution, ts })
    }
  }
  return jobs
}

/** What Aureon needs per exercise, from the sandbox's raw results. */
export function validationResults(exercises: Exercise[], ids: string[], raw: Record<string, RunOut>): Record<string, RunResult> {
  const all = (r?: RunOut) => !!r && !r.error && !!r.passed?.length && r.passed.every(Boolean)
  const out: Record<string, RunResult> = {}
  for (const e of exercises.filter((x) => ids.includes(x.id))) {
    if (e.kind === 'predict_output') {
      const r = raw[`${e.id}::out`]
      out[e.id] = r?.error ? { error: r.error } : { output: r?.output ?? '' }
    } else if (e.kind === 'fix_bug') {
      const sol = raw[`${e.id}::sol`]
      out[e.id] = { solution_passed: all(sol), buggy_failed: !all(raw[`${e.id}::bug`]), detail: sol?.error }
    } else if (e.kind === 'write_from_memory') {
      const sol = raw[`${e.id}::sol`]
      out[e.id] = { solution_passed: all(sol), detail: sol?.error }
    } else if (e.kind === 'fill_missing') {
      const f = raw[`${e.id}::fill`]
      const ref = raw[`${e.id}::out`]
      const ok = !!f && !f.error && (e.tests.length ? all(f) : !ref || (!ref.error && sameOutput(f.output ?? '', ref.output ?? '')))
      out[e.id] = { solution_passed: ok, detail: f?.error ?? (ok ? undefined : 'the filled-in code does not behave like the solution') }
    }
  }
  return out
}
