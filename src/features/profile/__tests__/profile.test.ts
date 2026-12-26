/**
 * Profile: partial dates, the timeline's parallel tracks, the document mutations and the store's
 * saving (real outcome only, failures kept in memory with Retry, undo/redo). Dates are fixed
 * years that can't be "today" and the clock is passed in, so nothing depends on the current date.
 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dateErrors, emptyEntry, fmtRange, layoutTimeline, monthIndex, newId, relations, sectionEntries } from '../doc'
import { addEntry, addSection, duplicateSection, moveEntry, orderSections, removeEntry } from '../mutations'
import type { Entry, OwnedProfile, ProfileDoc } from '../types'

const NOW = new Date(2031, 4, 15) // a fixed day, never "today"
const e = (id: string, kind: Entry['kind'], start: string | null, end: string | null = null, ongoing = false, related: string[] = []): Entry => ({
  ...emptyEntry(kind, id, id.toUpperCase()), start, end, ongoing, related,
})
const doc = (entries: Entry[] = []): ProfileDoc => ({
  schema: 1,
  hero: { name: 'A', headline: '', roles: [], summary: '', location: '', photo: null, links: [], ticker: [] },
  sections: [
    { id: 'exp', kind: 'experience', title: 'Experience', size: 'l', visibility: 'public', collapsed: false, body: '', items: [], order: [] },
    { id: 'proj', kind: 'projects', title: 'Projects', size: 'w', visibility: 'public', collapsed: false, body: '', items: [{ id: 'i1', title: 'x', body: '', tag: '', visibility: 'public' }], order: [] },
  ],
  entries,
  skills: [],
})

describe('partial dates', () => {
  it('orders and formats only what is written', () => {
    expect(monthIndex('2021') < monthIndex('2021-03')).toBe(true)
    expect(monthIndex('2021', true)).toBe(monthIndex('2022'))
    expect(fmtRange({ start: '2021-06', end: null, ongoing: true, dates_text: '' })).toBe('Jun 2021 – present')
    expect(fmtRange({ start: '2019', end: '2022', ongoing: false, dates_text: '' })).toBe('2019 – 2022')
    expect(fmtRange({ start: null, end: null, ongoing: false, dates_text: 'old text' })).toBe('old text')
  })
  it('explains bad dates per field, like Aureon', () => {
    expect(dateErrors({ start: '2021-13', end: null, ongoing: false }).start).toMatch(/year/)
    expect(dateErrors({ start: null, end: '2021', ongoing: false }).start).toMatch(/started/)
    expect(dateErrors({ start: '2021', end: '2022', ongoing: true }).end).toMatch(/ongoing/)
    expect(dateErrors({ start: '2022-05', end: '2021', ongoing: false }).end).toMatch(/before/)
    expect(dateErrors({ start: '2021-05', end: '2021-05', ongoing: false })).toEqual({})
  })
  it('makes unique ids', () => {
    expect(newId('Aureon Beast', ['aureon-beast'])).toBe('aureon-beast-2')
    expect(newId('!!!', [], 'entry')).toBe('entry')
  })
})

describe('the career timeline', () => {
  const parallel = [
    e('job', 'work', '2019-01', null, true),
    e('aquakart', 'business', '2020-03', null, true, ['astra']),
    e('astra', 'project', '2022', null, true),
    e('aureon', 'project', '2023-06', null, true, ['astra']),
    e('old', 'project', '2018', '2019'),
    e('prize', 'achievement', '2021-09'),
    e('nodate', 'project', null),
  ]
  it('puts overlapping entries of one track in their own lanes', () => {
    const L = layoutTimeline(parallel, NOW)
    const proj = L.tracks.find((t) => t.kind === 'project')!
    expect(proj.lanes).toBe(2) // astra and aureon run at once; "old" ended before them
    const lanes = Object.fromEntries(proj.bars.map((b) => [b.entry.id, b.lane]))
    expect(lanes.astra).not.toBe(lanes.aureon)
    expect(lanes.old).toBe(lanes.astra)
  })
  it('never places an undated entry, and ongoing entries run to now', () => {
    const L = layoutTimeline(parallel, NOW)
    expect(L.undated.map((x) => x.id)).toEqual(['nodate'])
    const job = L.tracks.flatMap((t) => t.bars).find((b) => b.entry.id === 'job')!
    expect(job.e).toBeCloseTo(L.now, 5)
    const prize = L.tracks.flatMap((t) => t.bars).find((b) => b.entry.id === 'prize')!
    expect(prize.point).toBe(true)
    expect(L.years[0]).toBe(2018)
    expect(L.years.at(-1)).toBe(2032)
  })
  it('keeps track order and filters by track', () => {
    const L = layoutTimeline(parallel, NOW, { kinds: new Set(['work', 'business']) })
    expect(L.tracks.map((t) => t.kind)).toEqual(['work', 'business'])
    expect(L.undated).toEqual([])
  })
  it('joins related entries once, only when both are on the axis', () => {
    const pairs = relations(layoutTimeline(parallel, NOW)).map(([a, b]) => [a.entry.id, b.entry.id].sort().join('|'))
    expect(pairs.sort()).toEqual(['aquakart|astra', 'astra|aureon'])
    expect(relations(layoutTimeline(parallel, NOW, { kinds: new Set(['business']) }))).toEqual([])
  })
  it('an empty profile has an empty timeline, not an invented one', () => {
    const L = layoutTimeline([], NOW)
    expect(L.tracks).toEqual([])
  })
})

describe('mutations: one record, both views', () => {
  it('lists a section’s entries in its order and moves them', () => {
    const d = doc([e('a', 'work', '2020'), e('b', 'work', '2021'), e('p', 'project', null)])
    expect(sectionEntries(d, d.sections[0]).map((x) => x.id)).toEqual(['a', 'b'])
    moveEntry(d, 'exp', 'b', -1)
    expect(sectionEntries(d, d.sections[0]).map((x) => x.id)).toEqual(['b', 'a'])
  })
  it('deleting an entry removes the references to it', () => {
    const d = doc([e('a', 'work', '2020', null, false, ['b']), e('b', 'work', '2021')])
    d.sections[0].order = ['b', 'a']
    removeEntry(d, 'b')
    expect(d.entries.map((x) => x.id)).toEqual(['a'])
    expect(d.entries[0].related).toEqual([])
    expect(d.sections[0].order).toEqual(['a'])
  })
  it('adds, duplicates and reorders sections with unique ids', () => {
    const d = doc()
    const id = addSection(d, 'custom')
    const copy = duplicateSection(d, 'proj')!
    const ids = d.sections.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(d.sections.find((s) => s.id === copy)!.items[0].id).not.toBe('i1')
    orderSections(d, [id, 'exp'])
    expect(d.sections.map((s) => s.id).slice(0, 2)).toEqual([id, 'exp'])
    expect(d.sections).toHaveLength(4)
    const eid = addEntry(d, 'work', 'Engineer')
    expect(d.entries.find((x) => x.id === eid)?.start).toBeNull() // no date is guessed
  })
})

// --- the store, against a mocked API --------------------------------------------------------
const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
  public: vi.fn(),
  preview: vi.fn(),
  get: vi.fn(),
  unpublish: vi.fn(),
  upload: vi.fn(),
}))
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), profileApi: api }))
const owned = (d: ProfileDoc, version: number, unpublished = true): OwnedProfile => ({
  handle: 'me', is_primary: true, draft: d, published: d, version, source: 'legacy', has_unpublished: unpublished,
  updated_at: '2031-01-01T00:00:00Z', published_at: '2031-01-01T00:00:00Z',
})

describe('saving', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(api).forEach((f) => f.mockReset())
  })
  async function ready() {
    const { useProfile } = await import('../store')
    const s = useProfile()
    api.list.mockResolvedValue([owned(doc([e('a', 'work', '2020')]), 3, false)])
    await s.load(true)
    return s
  }
  it('saves each change with the current version and reports the real outcome', async () => {
    const s = await ready()
    expect(s.owner).toBe(true)
    api.save.mockImplementation(async (_h: string, v: number, d: ProfileDoc) => owned(d, v + 1))
    await s.commit((d) => (d.hero.name = 'B'))
    expect(api.save).toHaveBeenCalledWith('me', 3, expect.objectContaining({ hero: expect.objectContaining({ name: 'B' }) }))
    expect(s.save.state).toBe('saved')
    expect(s.version).toBe(4)
    expect(s.hasUnpublished).toBe(true)
  })
  it('a failed save keeps the change in memory, says so, and Retry sends it again', async () => {
    const s = await ready()
    api.save.mockRejectedValueOnce(Object.assign(new Error('Network error'), { code: 'network', status: 0 }))
    await s.commit((d) => (d.hero.name = 'Kept'))
    expect(s.save.state).toBe('failed')
    expect(s.unsaved).toBe(true)
    expect(s.doc?.hero.name).toBe('Kept')
    api.save.mockImplementation(async (_h: string, v: number, d: ProfileDoc) => owned(d, v + 1))
    await s.persist()
    expect(s.save.state).toBe('saved')
    expect(s.unsaved).toBe(false)
  })
  it('a stale version is reported, not overwritten', async () => {
    const s = await ready()
    api.save.mockRejectedValueOnce(Object.assign(new Error('changed elsewhere'), { code: 'stale', status: 409 }))
    await s.commit((d) => (d.hero.name = 'X'))
    expect(s.save.state).toBe('stale')
    expect(api.save).toHaveBeenCalledTimes(1)
  })
  it('undo and redo restore documents and save them', async () => {
    const s = await ready()
    api.save.mockImplementation(async (_h: string, v: number, d: ProfileDoc) => owned(d, v + 1))
    await s.commit((d) => (d.hero.name = 'One'))
    await s.commit((d) => (d.hero.name = 'Two'))
    s.undo()
    expect(s.doc?.hero.name).toBe('One')
    s.redo()
    expect(s.doc?.hero.name).toBe('Two')
    await s.settled()
    expect(api.save.mock.calls.at(-1)?.[2].hero.name).toBe('Two')
  })
  it('a visitor (not an admin) gets the published page', async () => {
    const { useProfile } = await import('../store')
    const s = useProfile()
    api.list.mockRejectedValue(Object.assign(new (await import('../api')).ProfileError('admin role required', 403, null)))
    api.public.mockResolvedValue({ handle: 'me', document: doc(), published_at: null })
    await s.load(true)
    expect(s.owner).toBe(false)
    expect(s.editable).toBe(false)
    expect(s.phase).toBe('ready')
  })
  it('an unpublished profile is said to be unpublished', async () => {
    const { useProfile } = await import('../store')
    const { ProfileError } = await import('../api')
    const s = useProfile()
    api.public.mockRejectedValue(new ProfileError('profile not found', 404, null))
    await s.load(false)
    expect(s.phase).toBe('unpublished')
  })
})
