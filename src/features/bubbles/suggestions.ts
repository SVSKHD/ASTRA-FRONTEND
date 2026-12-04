/**
 * Bubbles' task suggestions: spelling/grammar fixes, missing tags, likely
 * duplicates and a break-down for long tasks. Client-side heuristics for now
 * (Integration Report: "Simulated"); a server analysis can replace `analyze`.
 * Used by the todo list, the Bubbles dialog and the approval inbox.
 */
import { nowStamp } from '@/lib/date'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import type { Task } from '@/types'

export const SPELL: Record<string, string> = {
  recieve: 'receive', teh: 'the', adress: 'address', seperate: 'separate', seperately: 'separately', definately: 'definitely',
  occured: 'occurred', untill: 'until', wich: 'which', enviroment: 'environment', reponse: 'response', paymnet: 'payment',
  calender: 'calendar', reveiw: 'review', slipage: 'slippage', folow: 'follow', backround: 'background', contracter: 'contractor',
  tommorow: 'tomorrow', acheive: 'achieve',
}
const matchCase = (w: string, to: string) => (w[0] === w[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)

export interface TextChange {
  id: string
  field: 'title' | 'desc'
  idx?: number
  /** 'cap' = capitalise first letter, 'end' = add a full stop */
  fn?: 'cap' | 'end'
  from: string
  to: string
  kind: 'Spelling' | 'Grammar'
  why: string
}
export interface TaskAnalysis {
  sig: string
  ch: TextChange[]
  /** tags Bubbles thinks are missing */
  tags: string[]
  /** open tasks with very similar titles */
  dups: Task[]
  /** suggested subtasks for long tasks */
  brk: string[]
  /** signature of the content that was analysed; stored as aiSeen when dismissed */
  key: string
}

const KEYWORD_TAGS: Record<string, RegExp> = {
  development: /\b(agent|pr|deploy|ci|node|api|webhook|refactor|tokens?|server)\b/i,
  aquakart: /\b(aquakart|supplier|product|storefront|inventory|cartridges?)\b/i,
  finance: /\b(bill|tax|budget|invoice|gst)\b/i,
  trading: /\b(trading|slippage|slipage|journal)\b/i,
  writing: /\b(blog|post|copy|changelog)\b/i,
  health: /\b(run|yoga|gym|dentist)\b/i,
}

const cache = new Map<string, TaskAnalysis>()

export function analyze(t: Task, all: Task[]): TaskAnalysis {
  const sig = `${t.title}|${t.desc}|${t.tags.join(',')}|${all.length}|${t.done}`
  const c = cache.get(t.id)
  if (c && c.sig === sig) return c
  const ch: TextChange[] = []
  const scan = (field: 'title' | 'desc', txt: string) => {
    if (!txt) return
    txt.replace(/[A-Za-z][A-Za-z']*/g, (w, idx: number) => {
      const to = SPELL[w.toLowerCase()]
      if (to) ch.push({ id: field + idx, field, idx, from: w, to: matchCase(w, to), kind: 'Spelling', why: `“${w}” looks misspelled` })
      return w
    })
    const ds = txt.indexOf('  ')
    if (ds >= 0) ch.push({ id: field + 'ds', field, idx: ds, from: '  ', to: ' ', kind: 'Grammar', why: 'Double space' })
    if (field === 'desc') {
      const fw = txt.split(' ')[0]
      const lw = txt.trim().split(' ').slice(-1)[0]
      if (/^[a-z]/.test(txt)) ch.push({ id: 'cap', field, fn: 'cap', kind: 'Grammar', why: 'Start with a capital letter', from: fw, to: fw[0].toUpperCase() + fw.slice(1) })
      if (!/[.!?]\s*$/.test(txt)) ch.push({ id: 'end', field, fn: 'end', kind: 'Grammar', why: 'End with a full stop', from: lw, to: lw + '.' })
    }
  }
  scan('title', t.title)
  scan('desc', t.desc)
  const tags = t.done ? [] : Object.keys(KEYWORD_TAGS).filter((g) => !t.tags.includes(g) && KEYWORD_TAGS[g].test(t.title + ' ' + t.desc)).slice(0, 2)
  const words = (x: string) => new Set(x.toLowerCase().split(/\W+/).filter((w) => w.length > 3))
  const A = words(t.title)
  const dups = t.done
    ? []
    : all.filter((o) => o.id !== t.id && !o.done).filter((o) => {
        const B = words(o.title)
        let n = 0
        A.forEach((w) => B.has(w) && n++)
        return A.size > 1 && n / Math.min(A.size, Math.max(1, B.size)) >= 0.6
      })
  const brk =
    t.dur >= 120 && !t.done
      ? ['Outline the approach', 'Do the main change', 'Review, test and tidy up'].map((x) => t.title.split(' ').slice(0, 3).join(' ') + ' · ' + x)
      : []
  const res = { sig, ch, tags, dups, brk, key: `${t.title}|${t.desc}|${t.tags.join(',')}` }
  cache.set(t.id, res)
  return res
}

/** Does Bubbles have an unseen suggestion for this task? */
export function aiPending(t: Task): boolean {
  if (!useSettings().s.aiOn) return false
  const a = analyze(t, useWorkspace().tasks)
  return a.ch.length + a.tags.length + a.dups.length + a.brk.length > 0 && t.aiSeen !== a.key
}

/** Apply the selected text changes to a task's title and description. */
export function applyChanges(t: Task, a: TaskAnalysis, sel: Record<string, boolean>) {
  const run = (field: 'title' | 'desc', txt: string) => {
    txt = txt || ''
    a.ch
      .filter((c) => c.field === field && sel[c.id] && !c.fn)
      .sort((x, y) => (y.idx ?? 0) - (x.idx ?? 0))
      .forEach((c) => {
        txt = txt.slice(0, c.idx) + c.to + txt.slice((c.idx ?? 0) + c.from.length)
      })
    a.ch
      .filter((c) => c.field === field && sel[c.id] && c.fn)
      .forEach((c) => {
        if (c.fn === 'cap') txt = txt.charAt(0).toUpperCase() + txt.slice(1)
        if (c.fn === 'end') txt = txt.trimEnd() + '.'
      })
    return txt
  }
  return { title: run('title', t.title), desc: run('desc', t.desc) }
}

export interface AiHistoryEntry {
  at: string
  before: { title: string; desc: string; tags: string[] }
}

/**
 * Accept edits on a task, keeping the original in aiHist so it can be undone.
 * Returns false when nothing changed.
 */
export function acceptEdits(taskId: string, next: { title: string; desc: string; tags: string[] }, logMeta: string) {
  const ws = useWorkspace()
  const t = ws.task(taskId)
  if (!t) return false
  const hist = ((t.aiHist as AiHistoryEntry[] | undefined) || []).concat({ at: nowStamp(), before: { title: t.title, desc: t.desc, tags: t.tags } })
  ws.updTask(t.id, { ...next, aiHist: hist, aiSeen: `${next.title}|${next.desc}|${next.tags.join(',')}` })
  ws.addLog('ai_accept', next.title, { k: 'task', id: t.id }, logMeta)
  return true
}

/** Approve every text fix for a task (used by the approval inbox bulk action). */
export function acceptAllFixes(taskId: string, logMeta = 'Approved in the inbox · original kept') {
  const ws = useWorkspace()
  const t = ws.task(taskId)
  if (!t) return
  const a = analyze(t, ws.tasks)
  const p = applyChanges(t, a, Object.fromEntries(a.ch.map((c) => [c.id, true])))
  acceptEdits(t.id, { ...p, tags: t.tags }, logMeta)
}

/** Restore the version before the last accepted Bubbles edit. */
export function undoAi(taskId: string) {
  const ws = useWorkspace()
  const t = ws.task(taskId)
  const h = ((t?.aiHist as AiHistoryEntry[] | undefined) || []).slice()
  if (!t || !h.length) return false
  const last = h.pop()!
  ws.updTask(taskId, { ...last.before, aiHist: h, aiSeen: `${last.before.title}|${last.before.desc}|${last.before.tags.join(',')}` })
  ws.addLog('ai_accept', last.before.title, { k: 'task', id: taskId }, 'Bubbles edit undone')
  return true
}

/** Dismiss the current suggestions for a task (keep the original). */
export function dismissAi(taskId: string) {
  const ws = useWorkspace()
  const t = ws.task(taskId)
  if (t) ws.updTask(t.id, { aiSeen: analyze(t, ws.tasks).key })
}

/** Word-level diff for before/after previews. */
export function wordDiff(a: string, b: string) {
  const tok = (s: string) => String(s || '').split(/(\s+)/).filter((x) => x !== '')
  const A = tok(a)
  const B = tok(b)
  const n = A.length
  const m = B.length
  const D = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) D[i][j] = A[i] === B[j] ? D[i + 1][j + 1] + 1 : Math.max(D[i + 1][j], D[i][j + 1])
  const o: { t: string; k: 's' | 'd' | 'a' }[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      o.push({ t: A[i], k: 's' })
      i++
      j++
    } else if (D[i + 1][j] >= D[i][j + 1]) o.push({ t: A[i++], k: 'd' })
    else o.push({ t: B[j++], k: 'a' })
  }
  while (i < n) o.push({ t: A[i++], k: 'd' })
  while (j < m) o.push({ t: B[j++], k: 'a' })
  return o.map((x, key) => ({
    key,
    t: x.t,
    kind: x.k,
    bg: x.k === 'd' ? 'color-mix(in oklch, var(--bad) 18%, transparent)' : x.k === 'a' ? 'color-mix(in oklch, var(--ok) 22%, transparent)' : 'transparent',
    dec: x.k === 'd' ? 'line-through' : 'none',
    c: x.k === 'd' ? 'var(--bad)' : 'var(--text)',
  }))
}
