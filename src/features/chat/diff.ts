/**
 * Word-level comparison of two answers (longest common subsequence). Words only in A or only in B
 * are marked; shared words are plain. Bounded: past 2500 words per side it compares sentences.
 */
export interface DiffPart {
  t: string
  kind: 'same' | 'a' | 'b'
}
const words = (s: string): string[] => s.match(/\s+|[^\s]+/g) ?? []
/** comparable form of a word; whitespace and punctuation-only tokens become '' (never matched) */
const norm = (w: string) => w.toLowerCase().replace(/[.,;:!?*_`"“”'’()[\]]/g, '').trim()

function lcs(a: string[], b: string[]): [number, number][] {
  const A = a.map(norm)
  const B = b.map(norm)
  const n = A.length
  const m = B.length
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] && A[i] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j] && A[i]) {
      pairs.push([i, j])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }
  return pairs
}

/** Both sides, each as parts marked same / only-here. */
export function diffWords(a: string, b: string): { a: DiffPart[]; b: DiffPart[]; shared: number } {
  let ta = words(a)
  let tb = words(b)
  const big = ta.length > 2500 || tb.length > 2500
  if (big) {
    ta = a.split(/(?<=[.!?\n])\s+/)
    tb = b.split(/(?<=[.!?\n])\s+/)
  }
  const pairs = lcs(ta, tb)
  const inA = new Set(pairs.map((p) => p[0]))
  const inB = new Set(pairs.map((p) => p[1]))
  const mark = (t: string[], keep: Set<number>, side: 'a' | 'b'): DiffPart[] => {
    const out: DiffPart[] = []
    t.forEach((w, i) => {
      const kind = keep.has(i) || !w.trim() ? 'same' : side
      const last = out[out.length - 1]
      if (last && last.kind === kind) last.t += (big ? ' ' : '') + w
      else out.push({ t: w, kind })
    })
    return out
  }
  const content = (t: string[]) => t.filter((w) => w.trim()).length || 1
  return { a: mark(ta, inA, 'a'), b: mark(tb, inB, 'b'), shared: Math.min(100, Math.round((pairs.length / Math.max(content(ta), content(tb))) * 100)) }
}
