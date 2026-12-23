import { describe, expect, it } from 'vitest'
import { alternatives, emptyFilters, facetsOf, loadCatalogue, loadInstructions, search, variations, within } from '../catalogue'

describe('exercise catalogue', async () => {
  const { items, meta } = await loadCatalogue()
  it('ships the whole public-domain dataset, text only', () => {
    expect(items.length).toBe(897)
    expect(meta.commit).toMatch(/^a304abf2/)
    expect(items.every((x) => x.ref.startsWith('cat:') && x.name && x.primary.length)).toBe(true)
    expect(JSON.stringify(items)).not.toMatch(/\.jpe?g|images\//)
  })
  it('search: every word must match; name prefix ranks first', () => {
    const r = search(items, { ...emptyFilters(), q: 'bench press' }, new Set())
    expect(r.length).toBeGreaterThan(3)
    expect(r[0].name.toLowerCase()).toContain('bench press')
    expect(search(items, { ...emptyFilters(), q: 'zzzz' }, new Set())).toEqual([])
  })
  it('filters by muscle, equipment, facet and favorites', () => {
    const r = search(items, { ...emptyFilters(), muscle: 'hamstrings', equipment: ['dumbbell'] }, new Set())
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((x) => x.equipment === 'dumbbell' && (x.primary.includes('hamstrings') || x.secondary.includes('hamstrings')))).toBe(true)
    expect(search(items, { ...emptyFilters(), facet: 'bodyweight' }, new Set()).every((x) => facetsOf(x).includes('bodyweight'))).toBe(true)
    expect(search(items, { ...emptyFilters(), facet: 'mobility' }, new Set()).length).toBeGreaterThan(10)
    const fav = items[5].ref
    expect(search(items, { ...emptyFilters(), favorites: true }, new Set([fav])).map((x) => x.ref)).toEqual([fav])
  })
  it('alternatives train the same muscles; variations share the movement', () => {
    const squat = items.find((x) => x.id === 'Barbell_Squat')!
    const alt = alternatives(squat, items)
    expect(alt.length).toBe(6)
    expect(alt.every((x) => x.primary.some((m) => squat.primary.includes(m)) && x.ref !== squat.ref)).toBe(true)
    const bench = items.find((x) => x.id === 'Barbell_Bench_Press_-_Medium_Grip')!
    expect(variations(bench, items).some((x) => /bench press/i.test(x.name))).toBe(true)
  })
  it('instructions load on demand', async () => {
    expect((await loadInstructions('cat:Barbell_Squat')).length).toBeGreaterThan(2)
    expect(await loadInstructions('custom:x')).toEqual([])
  })
  it('falls back to close spellings only when nothing matches exactly', () => {
    expect(within('sqaut', 'squat', 1)).toBe(true)
    expect(within('bench', 'bench', 0)).toBe(true)
    expect(within('curl', 'calf', 1)).toBe(false)
    const r = search(items, { ...emptyFilters(), q: 'barbel sqaut' }, new Set())
    expect(r.fuzzy).toBe(true)
    expect(r[0].name).toMatch(/Barbell .*Squat/)
    expect(search(items, { ...emptyFilters(), q: 'barbell squat' }, new Set()).fuzzy).toBeUndefined()
  })
})
