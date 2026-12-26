/**
 * Pure helpers for the profile document: partial dates, ids, field checks that mirror Aureon's
 * validation, which entries a section lists, and the career timeline's layout. No dates are ever
 * invented: an entry without a start date is "undated" and stays off the time axis.
 */
import type { Entry, EntryKind, ProfileDoc, Section, SectionKind } from './types'

export const PARTIAL = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Sections that list entries, and the entry kind each lists (same table as Aureon). */
export const SECTION_ENTRIES: Partial<Record<SectionKind, EntryKind>> = {
  experience: 'work',
  businesses: 'business',
  projects: 'project',
  education: 'education',
  certifications: 'certification',
  achievements: 'achievement',
  research: 'research',
}

/** Timeline tracks, in the order they stack. Labels are what a reader calls them. */
export const TRACKS: { kind: EntryKind; label: string; icon: string }[] = [
  { kind: 'work', label: 'Employment', icon: 'work' },
  { kind: 'business', label: 'Businesses', icon: 'storefront' },
  { kind: 'project', label: 'Projects', icon: 'deployed_code' },
  { kind: 'research', label: 'Research', icon: 'science' },
  { kind: 'education', label: 'Education', icon: 'school' },
  { kind: 'certification', label: 'Certifications', icon: 'workspace_premium' },
  { kind: 'skill', label: 'Skill development', icon: 'psychology' },
  { kind: 'achievement', label: 'Achievements', icon: 'emoji_events' },
  { kind: 'personal', label: 'Personal', icon: 'favorite' },
]
export const trackOf = (k: EntryKind) => TRACKS.find((t) => t.kind === k)!

/** Months since year 0: the first month of a partial start date, or the month after a partial end. */
export function monthIndex(d: string, end = false): number {
  const [y, m, day] = d.split('-').map(Number)
  if (!m) return y * 12 + (end ? 12 : 0)
  const base = y * 12 + (m - 1)
  if (!day) return base + (end ? 1 : 0)
  return base + (day - 1) / 31 + (end ? 1 / 31 : 0)
}
export const todayIndex = (now: Date) => now.getFullYear() * 12 + now.getMonth() + (now.getDate() - 1) / 31

export function fmtPartial(d: string | null): string {
  if (!d) return ''
  const [y, m, day] = d.split('-')
  if (!m) return y
  if (!day) return `${MONTHS[Number(m) - 1]} ${y}`
  return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`
}

/** "Jun 2021 – present", "2019 – 2022", "2020"; the old free-text dates when nothing structured. */
export function fmtRange(e: Pick<Entry, 'start' | 'end' | 'ongoing' | 'dates_text'>): string {
  if (!e.start) return e.dates_text || ''
  if (e.ongoing) return `${fmtPartial(e.start)} – present`
  if (e.end && e.end !== e.start) return `${fmtPartial(e.start)} – ${fmtPartial(e.end)}`
  return fmtPartial(e.start)
}

/** Field errors for an entry's dates, worded for the person editing (mirrors Aureon). */
export function dateErrors(e: Pick<Entry, 'start' | 'end' | 'ongoing'>): { start?: string; end?: string } {
  const out: { start?: string; end?: string } = {}
  if (e.start && !PARTIAL.test(e.start)) out.start = 'Use a year (2021), a month (2021-06) or a day (2021-06-14).'
  if (e.end && !PARTIAL.test(e.end)) out.end = 'Use a year (2021), a month (2021-06) or a day (2021-06-14).'
  if (out.start || out.end) return out
  if (e.end && !e.start) out.start = 'Add when it started, or clear the end date.'
  else if (e.ongoing && e.end) out.end = 'An ongoing entry has no end date.'
  else if (e.start && e.end && monthIndex(e.end, true) <= monthIndex(e.start)) out.end = 'This ends before it starts.'
  return out
}

export const URL_RE = /^(https:\/\/\S{3,500}|mailto:[^\s@]+@[^\s@]+|tel:\+?[0-9 ()-]{4,40})$/
export const urlError = (u: string) => (URL_RE.test(u.trim()) ? '' : 'Use an https:// address, mailto: or tel:.')

/** A new stable id from a title, unique among `taken`. */
export function newId(text: string, taken: Iterable<string>, prefix = 'x'): string {
  const used = new Set(taken)
  let base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || prefix
  if (!/^[a-z0-9]/.test(base)) base = `${prefix}-${base}`
  let out = base
  for (let n = 2; used.has(out); n++) out = `${base}-${n}`
  return out
}
export const allIds = (d: ProfileDoc) => [
  ...d.sections.flatMap((s) => [s.id, ...s.items.map((i) => i.id)]),
  ...d.entries.flatMap((e) => [e.id, ...e.links.map((l) => l.id)]),
  ...d.hero.links.map((l) => l.id),
  ...d.skills.map((g) => g.id),
]

/** The entries a section lists, in its order (entries not in `order` follow, as stored). */
export function sectionEntries(d: ProfileDoc, s: Section): Entry[] {
  const kind = SECTION_ENTRIES[s.kind]
  if (!kind) return []
  const mine = d.entries.filter((e) => e.kind === kind)
  const at = new Map(s.order.map((id, i) => [id, i]))
  return mine
    .map((e, i) => ({ e, k: at.has(e.id) ? at.get(e.id)! : 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.e)
}

export function emptyEntry(kind: EntryKind, id: string, title: string): Entry {
  return {
    id, kind, title, org: '', role: '', summary: '', bullets: [], tech: [], start: null, end: null, ongoing: false,
    dates_text: '', location: '', logo: null, images: [], links: [], related: [], facts: [], flow: [], flow_label: '',
    visibility: 'public', featured: false,
  }
}

export const SECTION_TEMPLATES: { kind: SectionKind; title: string; size: Section['size']; icon: string }[] = [
  { kind: 'about', title: 'About', size: 'l', icon: 'person' },
  { kind: 'experience', title: 'Experience', size: 'l', icon: 'work' },
  { kind: 'businesses', title: 'Businesses', size: 'm', icon: 'storefront' },
  { kind: 'projects', title: 'Projects', size: 'w', icon: 'deployed_code' },
  { kind: 'skills', title: 'Skills', size: 'l', icon: 'hub' },
  { kind: 'education', title: 'Education', size: 'm', icon: 'school' },
  { kind: 'certifications', title: 'Certifications', size: 'm', icon: 'workspace_premium' },
  { kind: 'achievements', title: 'Achievements', size: 'm', icon: 'emoji_events' },
  { kind: 'research', title: 'Research', size: 'm', icon: 'science' },
  { kind: 'learning', title: 'Learning goals', size: 'm', icon: 'flag' },
  { kind: 'interests', title: 'Interests', size: 's', icon: 'interests' },
  { kind: 'glance', title: 'At a glance', size: 'm', icon: 'bolt' },
  { kind: 'links', title: 'Links', size: 's', icon: 'link' },
  { kind: 'custom', title: 'New section', size: 'm', icon: 'add_notes' },
]
export const sectionIcon = (k: SectionKind) => SECTION_TEMPLATES.find((t) => t.kind === k)?.icon ?? 'notes'

// --- the career timeline --------------------------------------------------------------------

export interface Bar {
  entry: Entry
  /** months since year 0 */
  s: number
  e: number
  /** true when the entry has only a start: a single point in time */
  point: boolean
  lane: number
}
export interface Track { kind: EntryKind; label: string; icon: string; lanes: number; bars: Bar[] }
export interface Layout { min: number; max: number; now: number; tracks: Track[]; undated: Entry[]; years: number[] }

/**
 * Parallel tracks from the entries' own dates. Overlapping entries of one track get their own
 * lanes (greedy, by start), so five things at once stay five visible bars. Nothing without a
 * start date is placed; it is returned as `undated`.
 */
export function layoutTimeline(entries: Entry[], now: Date, opts: { kinds?: Set<EntryKind>; reverse?: boolean } = {}): Layout {
  const nowI = todayIndex(now)
  const dated = entries.filter((e) => e.start && PARTIAL.test(e.start) && (!opts.kinds || opts.kinds.has(e.kind)))
  const undated = entries.filter((e) => !(e.start && PARTIAL.test(e.start)) && (!opts.kinds || opts.kinds.has(e.kind)))
  const tracks: Track[] = []
  for (const t of TRACKS) {
    const mine = dated
      .filter((e) => e.kind === t.kind)
      .map((entry) => {
        const s = monthIndex(entry.start!)
        const point = !entry.end && !entry.ongoing
        const e = entry.ongoing ? Math.max(nowI, s + 1) : entry.end ? monthIndex(entry.end, true) : monthIndex(entry.start!, true)
        return { entry, s, e, point, lane: 0 }
      })
      .sort((a, b) => a.s - b.s || b.e - a.e)
    const laneEnds: number[] = []
    for (const b of mine) {
      let lane = laneEnds.findIndex((end) => end <= b.s)
      if (lane < 0) lane = laneEnds.length
      laneEnds[lane] = Math.max(b.e, b.s + 1)
      b.lane = lane
    }
    if (mine.length) tracks.push({ ...t, lanes: laneEnds.length, bars: mine })
  }
  const all = tracks.flatMap((t) => t.bars)
  const lo = all.length ? Math.min(...all.map((b) => b.s)) : nowI - 12
  const hi = all.length ? Math.max(nowI, ...all.map((b) => b.e)) : nowI
  const min = Math.floor(lo / 12) * 12
  const max = Math.ceil((hi + 1) / 12) * 12
  const years: number[] = []
  for (let y = min / 12; y <= max / 12; y++) years.push(y)
  if (opts.reverse) tracks.forEach((t) => t.bars.reverse())
  return { min, max, now: nowI, tracks, undated, years }
}

/** Pairs of related entries that are both on the axis (each pair once). */
export function relations(layout: Layout): [Bar, Bar][] {
  const by = new Map(layout.tracks.flatMap((t) => t.bars).map((b) => [b.entry.id, b]))
  const out: [Bar, Bar][] = []
  const seen = new Set<string>()
  for (const b of by.values())
    for (const r of b.entry.related) {
      const o = by.get(r)
      const key = [b.entry.id, r].sort().join('|')
      if (o && !seen.has(key)) {
        seen.add(key)
        out.push([b, o])
      }
    }
  return out
}

/** Deep copy for undo snapshots and drafts. */
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

export const LINK_ICON: Record<string, string> = {
  github: 'code', linkedin: 'work', website: 'language', email: 'mail', phone: 'call', x: 'tag', youtube: 'smart_display', other: 'link',
}
