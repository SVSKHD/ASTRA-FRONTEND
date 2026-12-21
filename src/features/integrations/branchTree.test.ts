import { describe, expect, it } from 'vitest'
import { buildBranchTree, labelWidth, layoutTree, withoutNodes, type BranchInfo } from './branchTree'

// newest first, like GitHub's commit list
const T = Array.from({ length: 20 }, (_, i) => 't' + i) // dev02: t0 (head) … t19
const commits: Record<string, string[]> = {
  dev02: T,
  develop: ['d2', 'd1', 'd0', ...T.slice(1)], // 3 ahead, forked when dev02 was at t1 → 1 behind
  'feat/glass': ['f1', 'f0', 'd2', 'd1', 'd0', ...T.slice(1)], // grew from develop's head
  'fix/retry': ['x1', 'x0', ...T.slice(4)], // 2 ahead, 4 behind
  'release/1.2': T.slice(2), // same as an older dev02 commit: 0 ahead, 2 behind
  ancient: Array.from({ length: 50 }, (_, i) => 'a' + i), // never meets dev02 within 50
}
const branches: BranchInfo[] = [
  { name: 'dev02', sha: 't0', protected: true },
  { name: 'develop', sha: 'd2', protected: false },
  { name: 'feat/glass', sha: 'f1', protected: false },
  { name: 'fix/retry', sha: 'x1', protected: false },
  { name: 'release/1.2', sha: 't2', protected: true },
  { name: 'ancient', sha: 'a0', protected: false },
]

describe('branch tree', () => {
  const nodes = buildBranchTree('dev02', branches, commits)
  const N = (n: string) => nodes.find((x) => x.name === n)!

  it('the default branch is the trunk', () => {
    expect(N('dev02')).toMatchObject({ isDefault: true, parent: null, depth: 0 })
    expect(N('dev02').children.sort()).toEqual(['ancient', 'develop', 'fix/retry', 'release/1.2'])
  })
  it('measures ahead and behind against the default branch', () => {
    expect(N('develop')).toMatchObject({ parent: 'dev02', ahead: 3, behind: 1, depth: 1 })
    expect(N('fix/retry')).toMatchObject({ ahead: 2, behind: 4 })
    expect(N('release/1.2')).toMatchObject({ ahead: 0, behind: 2 })
  })
  it('a branch made from another branch grows from it', () => {
    expect(N('feat/glass')).toMatchObject({ parent: 'develop', ahead: 2, depth: 2 })
    expect(N('develop').children).toEqual(['feat/glass'])
  })
  it('a fork older than the commits read shows as N+ ahead', () => {
    expect(N('ancient')).toMatchObject({ parent: 'dev02', ahead: 50, aheadMore: true, behind: null })
  })
  it('missing commit lists still give a tree (unknown counts)', () => {
    const t = buildBranchTree('main', [{ name: 'main', sha: 'm', protected: false }, { name: 'x', sha: 'y', protected: false }], {})
    expect(t.find((n) => n.name === 'x')).toMatchObject({ parent: 'main', ahead: null, behind: null })
  })
  it('two branches on the same commit do not become each other’s parent', () => {
    const t = buildBranchTree('main', [{ name: 'main', sha: 'm0', protected: false }, { name: 'a', sha: 'z1', protected: false }, { name: 'b', sha: 'z1', protected: false }], {
      main: ['m0', 'm1'],
      a: ['z1', 'm1'],
      b: ['z1', 'm1'],
    })
    expect(t.find((n) => n.name === 'a')!.parent).toBe('main')
    expect(t.find((n) => n.name === 'b')!.parent).toBe('main')
  })

  it('lays the tree out inside the drawing, newest forks highest', () => {
    for (const width of [300, 393, 700]) {
      const L = layoutTree(nodes, width)
      expect(L.limbs).toHaveLength(5)
      for (const l of L.limbs) {
        expect(l.tip.x).toBeGreaterThanOrEqual(0)
        expect(l.tip.x).toBeLessThanOrEqual(L.w)
        expect(l.tip.y).toBeGreaterThan(0)
        expect(l.tip.y).toBeLessThan(L.h)
      }
      const y = (n: string) => L.limbs.find((l) => l.name === n)!.from.y
      expect(y('develop')).toBeLessThan(y('fix/retry')) // 1 behind is newer than 4 behind
      // feat/glass starts on develop's limb, not on the trunk
      expect(L.limbs.find((l) => l.name === 'feat/glass')!.from.x).not.toBe(L.w / 2)
      expect(L.limbs.find((l) => l.name === 'develop')!.dots).toHaveLength(3)
    }
  })
  it('labels never overlap, and nothing climbs above the crown', () => {
    const box = (l: { name: string; label: { x: number; y: number }; anchor: string }, W: number) => {
      const w = labelWidth(l.name, W)
      const x0 = l.anchor === 'start' ? l.label.x : l.anchor === 'end' ? l.label.x - w : l.label.x - w / 2
      return { x0, x1: x0 + w, y0: l.label.y - 12, y1: l.label.y + 16 }
    }
    // a busy repo: nested branches on both sides
    const many = { ...commits, 'feat/a': ['fa', ...commits['fix/retry']], 'feat/b': ['fb', 'fb0', ...commits.develop] }
    const list = [...branches, { name: 'feat/a', sha: 'fa', protected: false }, { name: 'feat/b', sha: 'fb', protected: false }]
    const ns = buildBranchTree('dev02', list, many)
    for (const width of [393, 520, 700]) {
      const L = layoutTree(ns, width)
      const bs = L.limbs.map((l) => box(l, L.w))
      for (const b of bs) expect(b.x0 >= 0 && b.x1 <= L.w, 'label inside the drawing').toBe(true)
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++) {
          const a = bs[i], b = bs[j]
          const hit = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
          expect(hit, `${L.limbs[i].name} × ${L.limbs[j].name} at ${width}`).toBe(false)
        }
      for (const l of L.limbs) expect(l.tip.y, l.name).toBeGreaterThan(64 + 20)
    }
  })
  it('archived branches leave the tree; their sub-branches move to the nearest shown parent', () => {
    const t = withoutNodes(nodes, new Set(['develop']))
    expect(t.some((n) => n.name === 'develop')).toBe(false)
    const fg = t.find((n) => n.name === 'feat/glass')!
    expect(fg.parent).toBe('dev02')
    expect(fg.depth).toBe(1)
    expect(t.find((n) => n.isDefault)!.children).toContain('feat/glass')
    expect(layoutTree(t, 393).limbs.map((l) => l.name)).toContain('feat/glass')
  })

})
