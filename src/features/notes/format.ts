/**
 * Formatting a note's text (pure). The text is split into lines, every line gets a label (heading,
 * paragraph, list item…) and the Markdown is built here from the person's own words. The labels
 * come from simple rules on this device (`localLabel`) or from Gemini (formatAi.ts), which only
 * ever answers labels: no source of labels can change, drop or add a word (`sameWords` checks it).
 *
 * Structure that is already there wins: lists, checklists and headings keep their kind; code
 * blocks, tables, quotes, math, details, diagrams and rules are kept exactly as written.
 */
export type Label = 'h1' | 'h2' | 'h3' | 'p' | '+' | 'li' | 'li2' | 'todo' | 'quote' | 'code'
export const LABELS: Label[] = ['h1', 'h2', 'h3', 'p', '+', 'li', 'li2', 'todo', 'quote', 'code']

export interface Line {
  /** the words, without the list, number, heading or checklist marker */
  text: string
  raw: string
  /** a blank line stood before it */
  gap: boolean
  /** the marker the line was written with */
  mark: 'h' | 'li' | 'ol' | 'todo' | null
  depth: number
  num: string
  done: boolean
  local: Label
  /** kept exactly as written (code, tables, quotes…) */
  keep?: string
}

const BULLET = /^[-*+•◦▪●‣·➤]\s+/
const NUMBER = /^(\d{1,3})[.)]\s+/
const TASK = /^(?:[-*+•]\s+)?(?:\[( |x|X)?\]|([☐☑☒]))\s+/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}/
const CODE = /[;{}]\s*$|^\s*(const|let|var|import|export|def|class|function|return|public|private|#include)\b.*[=(;{:]|^\s*<\/?[a-z][\w-]*[^>]*>\s*$/
const indent = (s: string) => s.match(/^[ \t]*/)![0].replace(/\t/g, '    ').length

/** a very long line is offered sentence by sentence, so one pasted block can become paragraphs */
function pieces(s: string): string[] {
  if (/[`[*_$]/.test(s)) return [s]
  if ((s.match(/\s•\s/g) ?? []).length > 1) return s.split(/\s+(?=•\s)/)
  return s.length > 300 ? s.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{Lo}\p{N}])/u) : [s]
}

export function parse(src: string, o: { tables?: boolean } = {}): Line[] {
  const L = src.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n')
  const out: Line[] = []
  let gap = false
  const add = (x: Partial<Line>) => {
    out.push({ text: '', raw: '', gap, mark: null, depth: 0, num: '', done: false, local: 'p', ...x })
    gap = false
  }
  const until = (i: number, end: RegExp) => {
    let j = i + 1
    while (j < L.length && !end.test(L[j])) j++
    return Math.min(j + 1, L.length)
  }
  const run = (i: number, is: RegExp) => {
    let j = i
    while (j < L.length && is.test(L[j])) j++
    return j
  }
  /** indents of the open list levels */
  let levels: number[] = []
  for (let i = 0; i < L.length; ) {
    const l = L[i]
    if (!l.trim()) {
      gap = true
      i++
      continue
    }
    let to = 0
    if (/^```/.test(l)) to = until(i, /^```/)
    else if (/^\$\$/.test(l)) to = until(i, /^\$\$/)
    else if (/^:::details/.test(l)) to = until(i, /^:::\s*$/)
    else if (/^>/.test(l)) to = run(i, /^>/)
    else if (/^\s*\|.*\|\s*$/.test(l) && TABLE_SEP.test(L[i + 1] ?? '')) to = run(i, /^\s*\|/)
    else if (/^#{4,6}\s/.test(l) || /^(-{3,}|\*{3,})\s*$/.test(l.trim()) || /^\s*\[TOC\]\s*$/i.test(l)) to = i + 1
    if (to) {
      add({ keep: L.slice(i, to).join('\n') })
      levels = []
      i = to
      continue
    }
    // rows copied from a spreadsheet: the same number of tabs on every line
    const tabs = (s: string) => (/^\S/.test(s) && !s.includes('|') ? s.split('\t').length - 1 : 0)
    if (o.tables !== false && tabs(l)) {
      let j = i
      while (j < L.length && tabs(L[j]) === tabs(l)) j++
      if (j - i > 1) {
        const row = (s: string) => '| ' + s.split('\t').map((c) => c.trim()).join(' | ') + ' |'
        add({ keep: [row(l), '|' + '---|'.repeat(tabs(l) + 1), ...L.slice(i + 1, j).map(row)].join('\n') })
        levels = []
        i = j
        continue
      }
    }
    i++
    const s = l.trim()
    const depth = () => {
      const n = indent(l)
      levels = levels.filter((x) => x < n)
      levels.push(n)
      return levels.length - 1
    }
    let m: RegExpMatchArray | null
    if ((m = s.match(/^(#{1,3})\s+/))) {
      levels = []
      add({ raw: s, text: s.slice(m[0].length), mark: 'h', local: ('h' + m[1].length) as Label })
    } else if ((m = s.match(TASK))) {
      const done = /x/i.test(m[1] ?? '') || m[2] === '☑' || m[2] === '☒'
      add({ raw: s, text: s.slice(m[0].length), mark: 'todo', done, depth: depth(), local: 'todo' })
    } else if (BULLET.test(s) && pieces(s).length === 1) add({ raw: s, text: s.replace(BULLET, ''), mark: 'li', depth: depth(), local: 'li' })
    else if ((m = s.match(NUMBER))) add({ raw: s, text: s.slice(m[0].length), mark: 'ol', num: m[1], depth: depth(), local: 'li' })
    else {
      levels = []
      pieces(s).forEach((p, k) => {
        const b = BULLET.test(p)
        add({ raw: k ? p : l.trimEnd(), text: p.replace(BULLET, ''), mark: b ? 'li' : null, local: b ? 'li' : k ? '+' : 'p' })
      })
    }
  }
  out.forEach((x, i) => {
    if (!x.keep && !x.mark && x.local === 'p') x.local = localLabel(out, i)
  })
  // one line that looks like code is not a code block
  out.forEach((x, i) => {
    if (x.local === 'code' && out[i - 1]?.local !== 'code' && out[i + 1]?.local !== 'code') x.local = 'p'
  })
  return out
}

/** the label of an unmarked line, by rules that are only used when they are fairly certain */
function localLabel(all: Line[], i: number): Label {
  const x = all[i]
  const prev = all[i - 1]
  const next = all[i + 1]
  if (CODE.test(x.raw)) return 'code'
  // a line wrapped by an email or PDF goes on in the next one
  if (prev && !prev.keep && !x.gap && prev.mark !== 'h' && prev.text.length >= 50 && !/[.!?:;]$/.test(prev.text) && /^\p{Ll}/u.test(x.text)) return '+'
  const short = x.text.length <= 60 && x.text.split(/\s+/).length <= 9 && !/[.!?,;]$/.test(x.text) && !/^\p{Ll}|https?:|@/u.test(x.text)
  const alone = (!prev || x.gap || !!prev.keep) && !!next
  if (short && alone && (next.gap ? next.keep || next.mark || next.text.length > 60 : next.mark === 'li' || next.mark === 'ol' || next.mark === 'todo' || next.text.length > 80)) return i ? 'h3' : 'h2'
  return 'p'
}

/** Markdown from the lines; `labels[i]` is used for lines that carry no marker of their own. */
export function build(lines: Line[], labels: (Label | undefined)[] = []): string {
  const blocks: { k: string; t: string; gap: boolean }[] = []
  const counts: number[] = []
  const lists = new Set(['ul', 'ol'])
  lines.forEach((x, i) => {
    const last = blocks[blocks.length - 1]
    const push = (k: string, t: string) => blocks.push({ k, t, gap: x.gap })
    if (x.keep !== undefined) {
      counts.length = 0
      return void push('keep', x.keep)
    }
    const given = labels[i] ?? x.local
    // a numbered line may turn out to be a heading ("1. Introduction"); other markers stand
    const as: Label = !x.mark || (x.mark === 'ol' && /^h/.test(given)) ? given : x.mark === 'h' ? x.local : x.mark === 'todo' ? 'todo' : 'li'
    const own = x.mark === 'ol' ? `${x.num}. ${x.text}` : x.text
    if (as === '+' && last && (last.k === 'p' || last.k === 'quote' || lists.has(last.k))) return void (last.t += ' ' + x.text)
    if (as === 'li' || as === 'li2' || as === 'todo') {
      const d = x.mark ? x.depth : as === 'li2' && last && lists.has(last.k) ? 1 : 0
      counts.length = Math.min(counts.length, d + 1)
      while (counts.length <= d) counts.push(0)
      const pad = '  '.repeat(d)
      if (x.mark === 'ol') {
        // the editor numbers lists itself: a number it would change stays as text
        if (x.num === String(counts[d] + 1)) {
          counts[d]++
          return void push('ol', `${pad}${x.num}. ${x.text}`)
        }
        counts.length = 0
        return void push('p', `${x.num}) ${x.text}`)
      }
      counts[d] = 0
      return void push('ul', `${pad}- ${as === 'todo' ? `[${x.done ? 'x' : ' '}] ` : ''}${x.text}`)
    }
    counts.length = 0
    if (/^h/.test(as)) push('h', '#'.repeat(+as[1]) + ' ' + own)
    else if (as === 'quote') push('quote', '> ' + own)
    else if (as === 'code' && !x.raw.includes('```')) {
      if (last?.k === 'code') last.t += (x.gap ? '\n\n' : '\n') + x.raw
      else push('code', x.raw)
    } else push('p', own)
  })
  return blocks
    .map((b, i) => {
      const t = b.k === 'code' ? '```\n' + b.t + '\n```' : b.t
      const prev = blocks[i - 1]
      if (!prev) return t
      // nested items of another kind stay inside their list
      const tight = (lists.has(b.k) && lists.has(prev.k) && (b.k === prev.k || /^ /.test(b.t) || /^ /.test(prev.t))) || (b.k === 'quote' && prev.k === 'quote')
      return (tight ? '\n' : '\n\n') + t
    })
    .join('')
}

/** letters and digits only: what formatting must never touch */
const words = (s: string) => s.replace(/\[[xX]\]/g, '').replace(/[^\p{L}\p{M}\p{N}]/gu, '')
export const sameWords = (a: string, b: string) => words(a) === words(b)

export function formatLocal(src: string, o: { tables?: boolean } = {}): string {
  const md = build(parse(src, o))
  return sameWords(src, md) ? md : src
}
/** plain lines that the editor would run together, rather than Markdown written as such */
export const looksMarkdown = (s: string) => /^(#{1,6} |```|> |\s*[-*+] \[[ xX]\] |\|.*\|\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(\S+\)/m.test(s)

/** where `after` differs from `before`, in whole lines: what a paste put there */
export function inserted(before: string, after: string): { from: number; to: number } {
  const max = Math.min(before.length, after.length)
  let a = 0
  while (a < max && before[a] === after[a]) a++
  let z = 0
  while (z < max - a && before[before.length - 1 - z] === after[after.length - 1 - z]) z++
  let from = a === after.length || after[a] === '\n' ? a : after.lastIndexOf('\n', a - 1) + 1
  let to = after.length - z
  // not at a line's end: take the whole line
  if (z && after[to] !== '\n' && after[to - 1] !== '\n') to = after.indexOf('\n', to) < 0 ? after.length : after.indexOf('\n', to)
  while (from < to && after[from] === '\n') from++
  while (to > from && after[to - 1] === '\n') to--
  return { from, to }
}
