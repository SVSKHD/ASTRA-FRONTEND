/**
 * Branch tree: which branch grew out of which, and where to draw it.
 *
 * buildBranchTree() works from each branch's recent commits (newest first, as GitHub lists them):
 * a branch forks from the default branch at the first of its commits the default branch also
 * has; it forks from another branch when that branch's head is in its history before reaching
 * the default branch. `ahead` = its own commits since the fork, `behind` = how far the default
 * branch moved on since (only known against the default branch). Only the last N commits are
 * read, so a very old fork shows as "N+ ahead".
 *
 * layoutTree() turns that into SVG geometry: the default branch is a trunk growing upwards,
 * newest forks highest; branches grow out to alternating sides as curved limbs, branches of
 * branches grow off their parent's limb. Pure: no DOM, no stores.
 */

export interface BranchInfo {
  name: string
  sha: string | null
  protected: boolean
}
export interface BranchNode extends BranchInfo {
  isDefault: boolean
  parent: string | null
  /** commits on this branch since it split off (null = unknown) */
  ahead: number | null
  /** more than the commits read */
  aheadMore: boolean
  /** commits the default branch has that this one doesn't (only against the default branch) */
  behind: number | null
  depth: number
  children: string[]
}

export function buildBranchTree(def: string, branches: BranchInfo[], commits: Record<string, string[] | undefined>): BranchNode[] {
  const byName = new Map(branches.map((b) => [b.name, b]))
  const trunk = commits[def] ?? (byName.get(def)?.sha ? [byName.get(def)!.sha!] : [])
  const tIndex = new Map(trunk.map((s, i) => [s, i]))
  const nodes = new Map<string, BranchNode>()
  const root = byName.get(def) ?? { name: def, sha: trunk[0] ?? null, protected: false }
  nodes.set(def, { ...root, isDefault: true, parent: null, ahead: 0, aheadMore: false, behind: 0, depth: 0, children: [] })

  const others = branches.filter((b) => b.name !== def)
  // heads of other branches that are not on the trunk: candidates for "forked from a branch"
  const heads = new Map<string, string>()
  for (const b of others) if (b.sha && !tIndex.has(b.sha)) heads.set(b.sha, b.name)

  for (const b of others) {
    const list = commits[b.name]
    const n: BranchNode = { ...b, isDefault: false, parent: def, ahead: null, aheadMore: false, behind: null, depth: 1, children: [] }
    if (list?.length) {
      const fork = list.findIndex((s) => tIndex.has(s))
      // the nearest other branch head in this branch's history, before it meets the trunk
      const end = fork < 0 ? list.length : fork
      for (let j = 1; j < end; j++) {
        const owner = heads.get(list[j])
        if (owner && owner !== b.name) {
          n.parent = owner
          n.ahead = j
          break
        }
      }
      if (n.parent === def) {
        if (fork >= 0) {
          n.ahead = fork
          n.behind = tIndex.get(list[fork])!
        } else {
          n.ahead = list.length
          n.aheadMore = true
        }
      }
    }
    nodes.set(b.name, n)
  }

  // break any cycle (two branches claiming each other) by sending the later one to the trunk
  for (const n of nodes.values()) {
    const seen = new Set<string>([n.name])
    let p = n.parent
    while (p && p !== def) {
      if (seen.has(p)) {
        n.parent = def
        break
      }
      seen.add(p)
      p = nodes.get(p)?.parent ?? null
    }
  }
  for (const n of nodes.values()) if (n.parent) nodes.get(n.parent)?.children.push(n.name)
  const depth = (n: BranchNode): number => (n.parent ? depth(nodes.get(n.parent)!) + 1 : 0)
  for (const n of nodes.values()) n.depth = depth(n)
  return [...nodes.values()]
}

/* ---------- geometry ---------- */

export interface Pt {
  x: number
  y: number
}
export interface Limb {
  name: string
  depth: number
  side: -1 | 1
  d: string
  from: Pt
  tip: Pt
  dots: Pt[]
  label: Pt
  anchor: 'start' | 'end' | 'middle'
  hue: number
  order: number
}
export interface TreeLayout {
  w: number
  h: number
  trunk: { d: string; from: Pt; to: Pt; dots: Pt[] }
  limbs: Limb[]
}

const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}
const r1 = (n: number) => Math.round(n * 10) / 10
const hueOf = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360
  return h
}

const BAND = 58
/** label width estimate: the name (as BranchTree shortens it) or the sub-line, whichever is wider */
export const labelWidth = (name: string, w: number) => Math.max(Math.min(name.length, w < 420 ? 16 : 24) * 7.4, 124)

export function layoutTree(nodes: BranchNode[], width: number): TreeLayout {
  const w = Math.max(300, Math.round(width))
  // sub-branches climb this far per level; more on phones, where labels sit above the tips
  const SUB = w < 460 ? 84 : 58
  const cx = w / 2
  const byName = new Map(nodes.map((n) => [n.name, n]))
  const root = nodes.find((n) => n.isDefault)
  const first = (root?.children ?? [])
    .map((c) => byName.get(c)!)
    .sort((a, b) => (a.behind ?? 1e9) - (b.behind ?? 1e9) || a.name.localeCompare(b.name))
  // every first-level limb gets its own band; sub-branches grow upward, so a limb with them gets room above it
  const desc = (n: BranchNode): number => n.children.reduce((s, c) => s + 1 + (byName.get(c) ? desc(byName.get(c)!) : 0), 0)
  const room = first.map((n) => (desc(n) ? 30 + desc(n) * SUB : 0))
  const top = 64
  const h = Math.max(340, top + 64 + room.reduce((s, x) => s + x, 0) + first.length * BAND + 30)
  const bottom = h - 26
  const trunk = { from: { x: cx, y: bottom }, to: { x: cx, y: top }, d: `M${r1(cx)} ${bottom} L${r1(cx)} ${top}`, dots: [] as Pt[] }
  for (let i = 1; i <= 4; i++) trunk.dots.push({ x: cx, y: r1(bottom - ((bottom - top) * i) / 5) })

  const limbs: Limb[] = []
  const maxReach = cx - 28
  let order = 0
  const grow = (n: BranchNode, from: Pt, side: -1 | 1, depth: number, slot: number, limit = maxReach) => {
    const a = Math.min(n.ahead ?? 4, 12)
    // first-level limbs reach outward; sub-branches are shorter and climb (slot spreads siblings apart)
    const reach = depth === 1 ? Math.min(maxReach, 64 + a * 13) : Math.max(18, Math.min(limit, 34 + a * 6))
    const rise = depth === 1 ? 22 + a * 2 : SUB + 8 + slot * SUB
    const tip = { x: r1(from.x + side * Math.max(30, reach)), y: r1(from.y - rise) }
    const c1 = { x: from.x + side * reach * 0.42, y: from.y }
    const c2 = { x: from.x + side * reach * 0.78, y: from.y - rise * 0.25 }
    const k = Math.min(n.ahead ?? 0, 5)
    const dots: Pt[] = []
    for (let j = 1; j <= k; j++) {
      const p = bez(from, c1, c2, tip, j / (k + 1))
      dots.push({ x: r1(p.x), y: r1(p.y) })
    }
    // labels sit beside the tip, outward; when that would leave the drawing, centred above the tip
    const lw = labelWidth(n.name, w)
    const fits = side > 0 ? tip.x + 10 + lw <= w - 4 : tip.x - 10 - lw >= 4
    // a branch with sub-branches keeps the space above its tip for them: its label goes under its own limb
    const under = !fits && n.children.length > 0
    const label = fits
      ? { x: r1(tip.x + side * 10), y: r1(tip.y + 4) }
      : under
        ? { x: r1(from.x + side * 14), y: r1(from.y + 22) }
        : { x: r1(Math.min(w - 4 - lw / 2, Math.max(4 + lw / 2, tip.x))), y: r1(tip.y - 30) }
    limbs.push({
      name: n.name, depth, side, from, tip, dots, label,
      anchor: fits || under ? (side > 0 ? 'start' : 'end') : 'middle',
      d: `M${r1(from.x)} ${r1(from.y)} C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${tip.x} ${tip.y}`,
      hue: hueOf(n.name),
      order: order++,
    })
    // branches of this branch grow off its limb, further out and up
    n.children.forEach((c, i) => {
      const child = byName.get(c)
      if (!child) return
      // they start nearer the trunk and stay inside the parent's tip, so they never cross its label
      const at = bez(from, c1, c2, tip, 0.42 - Math.min(i, 3) * 0.06)
      grow(child, { x: r1(at.x), y: r1(at.y) }, side, depth + 1, i, Math.abs(tip.x - at.x) * 0.55)
    })
  }
  // bands from below the crown down the trunk; spread out when the drawing is taller than needed
  const need = room.reduce((s, x) => s + x, 0) + first.length * BAND
  const stretch = first.length ? Math.max(1, (bottom - 40 - (top + 64)) / Math.max(1, need)) : 1
  let y = top + 64
  first.forEach((n, i) => {
    y += room[i] * stretch
    grow(n, { x: cx, y: r1(y) }, i % 2 === 0 ? 1 : -1, 1, 0)
    y += BAND * stretch
  })
  return { w, h, trunk, limbs }
}

/**
 * The tree without some branches (archived in the app): a hidden branch's sub-branches move up to
 * the nearest visible ancestor, so nothing is left floating.
 */
export function withoutNodes(nodes: BranchNode[], hide: Set<string>): BranchNode[] {
  if (!hide.size) return nodes
  const byName = new Map(nodes.map((n) => [n.name, n]))
  const up = (p: string | null): string | null => {
    let cur = p
    while (cur && hide.has(cur)) cur = byName.get(cur)?.parent ?? null
    return cur
  }
  const kept = nodes.filter((n) => n.isDefault || !hide.has(n.name)).map((n) => ({ ...n, parent: n.isDefault ? null : up(n.parent), children: [] as string[] }))
  const out = new Map(kept.map((n) => [n.name, n]))
  for (const n of kept) if (n.parent && out.has(n.parent)) out.get(n.parent)!.children.push(n.name)
  const depth = (n: BranchNode, seen = 0): number => (n.isDefault || !n.parent || seen > 50 ? 0 : 1 + depth(out.get(n.parent) ?? n, seen + 1))
  for (const n of kept) n.depth = n.isDefault ? 0 : depth(n)
  return kept
}
