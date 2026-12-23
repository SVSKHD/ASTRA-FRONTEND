/**
 * The exercise catalogue: free-exercise-db (public domain, text only; see data/LICENSE.md) plus
 * the person's own exercises. The index (18 KB gzip) loads when Fitness opens; instructions load
 * per exercise. Search, facets, alternatives and variations are deterministic, never AI.
 */
import type { Equipment, Exercise, Level, Muscle } from './types'

export interface CatalogueItem {
  /** `cat:<id>` or `custom:<uuid>` */
  ref: string
  id: string
  name: string
  category: string
  level: Level
  equipment: string
  force: 'push' | 'pull' | 'static' | null
  mechanic: 'compound' | 'isolation' | null
  primary: string[]
  secondary: string[]
  custom: boolean
  /** lower-cased words for search */
  hay: string
}
interface Raw {
  id: string
  n: string
  c: string
  l: Level
  e: string
  f: CatalogueItem['force']
  m: CatalogueItem['mechanic']
  p: string[]
  s: string[]
}

export const MUSCLE_LABEL: Record<Muscle, string> = {
  abdominals: 'Abs', abductors: 'Abductors', adductors: 'Adductors', biceps: 'Biceps', calves: 'Calves', chest: 'Chest',
  forearms: 'Forearms', glutes: 'Glutes', hamstrings: 'Hamstrings', lats: 'Lats', 'lower back': 'Lower back',
  'middle back': 'Middle back', neck: 'Neck', quadriceps: 'Quads', shoulders: 'Shoulders', traps: 'Traps', triceps: 'Triceps',
}
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  'body only': 'Bodyweight', barbell: 'Barbell', dumbbell: 'Dumbbell', kettlebells: 'Kettlebell', cable: 'Cable', machine: 'Machine',
  bands: 'Bands', 'e-z curl bar': 'EZ bar', 'exercise ball': 'Exercise ball', 'medicine ball': 'Medicine ball', 'foam roll': 'Foam roller', other: 'Other',
}
export const LEVEL_LABEL: Record<Level, string> = { beginner: 'Beginner', intermediate: 'Intermediate', expert: 'Expert' }

/** what the library filters on: the catalogue's categories plus views it derives */
export type Facet = 'strength' | 'bodyweight' | 'mobility' | 'stretching' | 'cardio' | 'plyometrics' | 'powerlifting' | 'olympic' | 'strongman'
export const FACETS: { k: Facet; l: string; i: string }[] = [
  { k: 'strength', l: 'Strength', i: 'fitness_center' },
  { k: 'bodyweight', l: 'Bodyweight', i: 'accessibility_new' },
  { k: 'mobility', l: 'Mobility', i: 'self_improvement' },
  { k: 'stretching', l: 'Stretching', i: 'airline_seat_flat' },
  { k: 'cardio', l: 'Cardio', i: 'directions_run' },
  { k: 'plyometrics', l: 'Plyometrics', i: 'sprint' },
  { k: 'powerlifting', l: 'Powerlifting', i: 'exercise' },
  { k: 'olympic', l: 'Olympic lifts', i: 'sports_gymnastics' },
  { k: 'strongman', l: 'Strongman', i: 'sports_kabaddi' },
]
/** dynamic, joint-moving stretches count as mobility (the catalogue has no mobility category) */
const MOBILITY = /\b(circles?|rotations?|swings?|roll(ing)?|mobility|twist|halo|windmill|cat|dislocat|pendulum|rocker|scorpion|inchworm|world.s greatest|spider|walking)\b/i
export function facetsOf(x: CatalogueItem): Facet[] {
  const f: Facet[] = []
  const c = x.category
  if (c === 'strength') f.push('strength')
  if (c === 'stretching') f.push('stretching')
  if (c === 'cardio') f.push('cardio')
  if (c === 'plyometrics') f.push('plyometrics')
  if (c === 'powerlifting') f.push('powerlifting', 'strength')
  if (c === 'olympic weightlifting') f.push('olympic', 'strength')
  if (c === 'strongman') f.push('strongman')
  if (c === 'mobility') f.push('mobility')
  if (c === 'bodyweight') f.push('bodyweight')
  if (x.equipment === 'body only' && c !== 'stretching' && !f.includes('bodyweight')) f.push('bodyweight')
  if ((c === 'stretching' && MOBILITY.test(x.name)) || x.equipment === 'foam roll') if (!f.includes('mobility')) f.push('mobility')
  return f
}

const hay = (x: Omit<CatalogueItem, 'hay'>) => [x.name, x.equipment, x.category, x.level, x.force ?? '', ...x.primary, ...x.secondary].join(' ').toLowerCase()

let cache: Promise<{ items: CatalogueItem[]; meta: { commit: string; count: number; license: string; source: string } }> | null = null
/** the bundled catalogue, loaded once (its own chunk) */
export function loadCatalogue() {
  cache ??= import('./data/exercises.json').then((m) => {
    const d = (m.default ?? m) as unknown as { meta: { commit: string; count: number; license: string; source: string }; items: Raw[] }
    const items = d.items.map((r): CatalogueItem => {
      const base = { ref: 'cat:' + r.id, id: r.id, name: r.n, category: r.c, level: r.l, equipment: r.e, force: r.f, mechanic: r.m, primary: r.p, secondary: r.s, custom: false }
      return { ...base, hay: hay(base) }
    })
    return { items, meta: d.meta }
  })
  return cache
}
let instr: Promise<Record<string, string[]>> | null = null
/** instructions for one catalogue exercise (loads the instructions chunk on first use) */
export async function loadInstructions(ref: string): Promise<string[]> {
  if (!ref.startsWith('cat:')) return []
  instr ??= import('./data/instructions.json').then((m) => (m.default ?? m) as unknown as Record<string, string[]>)
  return (await instr)[ref.slice(4)] ?? []
}

/** the person's own exercise, as a catalogue item */
export function fromCustom(e: Exercise): CatalogueItem {
  const base = {
    ref: e.ref || 'custom:' + e.id,
    id: e.id,
    name: e.name,
    category: e.category,
    level: e.level,
    equipment: e.equipment[0] ?? 'other',
    force: e.force,
    mechanic: e.mechanic,
    primary: e.primary_muscles,
    secondary: e.secondary_muscles,
    custom: true,
  }
  return { ...base, hay: hay(base) }
}

export interface Filters {
  q: string
  muscle: string
  equipment: string[]
  facet: Facet | ''
  level: Level | ''
  favorites: boolean
}
export const emptyFilters = (): Filters => ({ q: '', muscle: '', equipment: [], facet: '', level: '', favorites: false })

/** every word must match; names that start with the query rank first, then name matches */
/** edit distance (a swapped pair of letters counts as one), stopping once it is over `max` */
export function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  let pp: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1)
      best = Math.min(best, cur[j])
    }
    if (best > max) return false
    pp = prev
    prev = cur
  }
  return prev[b.length] <= max
}
/** a typed word close enough to a word of the exercise: 1 typo from 4 letters, 2 from 8 */
const near = (w: string, words: string[]) => {
  const max = w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0
  return max > 0 && words.some((x) => x.startsWith(w) || within(w, x.slice(0, Math.max(w.length, Math.min(x.length, w.length + max))), max))
}

/**
 * Filter and rank. Every typed word must be in the exercise (name, muscles, equipment…); when
 * nothing matches exactly, words a typo or two away count too (`fuzzy` on the result).
 */
export function search(items: CatalogueItem[], f: Filters, favs: Set<string>): CatalogueItem[] & { fuzzy?: boolean } {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const pool = items.filter(
    (x) =>
      (!f.favorites || favs.has(x.ref)) &&
      (!f.muscle || x.primary.includes(f.muscle) || x.secondary.includes(f.muscle)) &&
      (!f.equipment.length || f.equipment.includes(x.equipment)) &&
      (!f.level || x.level === f.level) &&
      (!f.facet || facetsOf(x).includes(f.facet)),
  )
  const q = words.join(' ')
  const rank = (list: CatalogueItem[], fuzzy = false) =>
    list
      .map((x) => {
        const n = x.name.toLowerCase()
        const nw = n.split(/[^a-z0-9]+/).filter(Boolean)
        // close spellings: how many typed words are (close to) words of the name itself
        const score = fuzzy ? words.filter((w) => n.includes(w) || near(w, nw)).length : !q ? 0 : n.startsWith(q) ? 3 : n.includes(q) ? 2 : words.every((w) => n.includes(w)) ? 1 : 0
        return { x, score: score + (f.muscle && x.primary.includes(f.muscle) ? 0.5 : 0) + (x.custom ? 0.25 : 0) }
      })
      // for close spellings, fewer extra words is the closer match
      .sort((a, b) => b.score - a.score || (fuzzy ? a.x.name.length - b.x.name.length : 0) || a.x.name.localeCompare(b.x.name))
      .map((o) => o.x)
  const exact = rank(words.length ? pool.filter((x) => words.every((w) => x.hay.includes(w))) : pool)
  if (exact.length || !words.length) return exact
  const close: CatalogueItem[] & { fuzzy?: boolean } = rank(
    pool.filter((x) => {
      const hw = x.hay.split(/[^a-z0-9]+/).filter(Boolean)
      return words.every((w) => x.hay.includes(w) || near(w, hw))
    }),
    true,
  )
  if (close.length) close.fuzzy = true
  return close
}

const overlap = (a: string[], b: string[]) => a.filter((m) => b.includes(m)).length
/**
 * Alternatives: exercises that train the same primary muscles the same way (force, mechanic),
 * preferring different equipment so there is always a swap when a machine is taken.
 */
export function alternatives(x: CatalogueItem, items: CatalogueItem[], n = 6, equipment?: string[]): CatalogueItem[] {
  return items
    .filter((y) => y.ref !== x.ref && overlap(x.primary, y.primary) > 0 && (!equipment?.length || equipment.includes(y.equipment)))
    .map((y) => ({
      y,
      s: overlap(x.primary, y.primary) * 4 + overlap(x.secondary, y.secondary) + (y.force === x.force ? 2 : 0) + (y.mechanic === x.mechanic ? 1 : 0) + (y.category === x.category ? 1 : 0) + (y.equipment !== x.equipment ? 0.5 : 0) - (y.level === 'expert' && x.level !== 'expert' ? 1 : 0),
    }))
    .sort((a, b) => b.s - a.s || a.y.name.localeCompare(b.y.name))
    .slice(0, n)
    .map((o) => o.y)
}

const MODIFIERS = new Set(
  'barbell dumbbell dumbbells cable machine smith kettlebell kettlebells band bands ez e-z bar seated standing incline decline flat one two arm arms single double alternating alternate close wide grip reverse neutral leg legs lying bent over with on the a and of to from behind front side lateral weighted assisted -'.split(' '),
)
const core = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => w && !MODIFIERS.has(w))
    .map((w) => w.replace(/(es|s)$/, ''))
/** variations: the same movement with other equipment, grip or position ("Bench Press" → "Incline Dumbbell Bench Press") */
export function variations(x: CatalogueItem, items: CatalogueItem[], n = 8): CatalogueItem[] {
  const k = core(x.name)
  if (!k.length) return []
  return items
    .filter((y) => y.ref !== x.ref && overlap(x.primary, y.primary) > 0)
    .map((y) => {
      const c = core(y.name)
      const shared = k.filter((w) => c.includes(w)).length
      return { y, s: shared / Math.max(k.length, c.length) }
    })
    .filter((o) => o.s >= 0.5)
    .sort((a, b) => b.s - a.s || a.y.name.localeCompare(b.y.name))
    .slice(0, n)
    .map((o) => o.y)
}
