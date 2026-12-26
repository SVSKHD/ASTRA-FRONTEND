/**
 * Every change the editor can make, as functions of the draft. The portfolio and the timeline
 * both call these, so a record edited in one view is the same record in the other: there is one
 * entry per thing, referenced by id, never a copy.
 */
import { SECTION_ENTRIES, SECTION_TEMPLATES, allIds, clone, emptyEntry, newId, sectionEntries } from './doc'
import type { Entry, EntryKind, Hero, Item, ProfileDoc, Section, SectionKind } from './types'

export function setHero(d: ProfileDoc, patch: Partial<Hero>) {
  Object.assign(d.hero, patch)
}

export function putEntry(d: ProfileDoc, e: Entry) {
  const i = d.entries.findIndex((x) => x.id === e.id)
  if (i >= 0) d.entries[i] = e
  else d.entries.push(e)
}

export function addEntry(d: ProfileDoc, kind: EntryKind, title = 'Untitled'): string {
  const id = newId(title, allIds(d), 'entry')
  d.entries.push(emptyEntry(kind, id, title))
  return id
}

export function removeEntry(d: ProfileDoc, id: string) {
  d.entries = d.entries.filter((e) => e.id !== id)
  for (const e of d.entries) e.related = e.related.filter((r) => r !== id)
  for (const s of d.sections) s.order = s.order.filter((r) => r !== id)
}

/** Move an entry earlier/later in its section's list (and fix the order to what is shown). */
export function moveEntry(d: ProfileDoc, sectionId: string, id: string, by: -1 | 1) {
  const s = d.sections.find((x) => x.id === sectionId)
  if (!s) return
  const ids = sectionEntries(d, s).map((e) => e.id)
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  s.order = ids
}

export function patchSection(d: ProfileDoc, id: string, patch: Partial<Section>) {
  const s = d.sections.find((x) => x.id === id)
  if (s) Object.assign(s, patch)
}

export function addSection(d: ProfileDoc, kind: SectionKind, at?: number): string {
  const t = SECTION_TEMPLATES.find((x) => x.kind === kind)!
  const id = newId(t.title, allIds(d), 's')
  const s: Section = { id, kind, title: t.title, size: t.size, visibility: 'public', collapsed: false, body: '', items: [], order: [] }
  d.sections.splice(at ?? d.sections.length, 0, s)
  return id
}

/** A copy of a section: text sections get their own items; entry sections list the same entries. */
export function duplicateSection(d: ProfileDoc, id: string): string | null {
  const i = d.sections.findIndex((x) => x.id === id)
  if (i < 0) return null
  const src = d.sections[i]
  const taken = allIds(d)
  const copy = clone(src)
  copy.id = newId(`${src.title} copy`, taken, 's')
  copy.title = `${src.title} (copy)`
  copy.items = copy.items.map((it) => ({ ...it, id: newId(`${copy.id}-${it.title || 'item'}`, [...taken, copy.id], 'i') }))
  // ids must stay unique among the copy's own items too
  const seen = new Set<string>()
  for (const it of copy.items) {
    if (seen.has(it.id)) it.id = newId(it.id, [...taken, ...seen], 'i')
    seen.add(it.id)
  }
  d.sections.splice(i + 1, 0, copy)
  return copy.id
}

export function removeSection(d: ProfileDoc, id: string) {
  d.sections = d.sections.filter((s) => s.id !== id)
}

/** Put the sections in this order (ids); unknown ids are ignored, missing ones keep their place at the end. */
export function orderSections(d: ProfileDoc, ids: string[]) {
  const by = new Map(d.sections.map((s) => [s.id, s]))
  const out = ids.map((i) => by.get(i)).filter((s): s is Section => !!s)
  for (const s of d.sections) if (!ids.includes(s.id)) out.push(s)
  d.sections = out
}

export function moveSection(d: ProfileDoc, id: string, by: -1 | 1) {
  const i = d.sections.findIndex((s) => s.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= d.sections.length) return
  ;[d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]]
}

export function addItem(d: ProfileDoc, sectionId: string, title = ''): string {
  const s = d.sections.find((x) => x.id === sectionId)!
  const id = newId(`${sectionId}-${title || 'item'}`, allIds(d), 'i')
  const it: Item = { id, title, body: '', tag: '', visibility: 'public' }
  s.items.push(it)
  return id
}
export function patchItem(d: ProfileDoc, sectionId: string, itemId: string, patch: Partial<Item>) {
  const it = d.sections.find((x) => x.id === sectionId)?.items.find((i) => i.id === itemId)
  if (it) Object.assign(it, patch)
}
export function removeItem(d: ProfileDoc, sectionId: string, itemId: string) {
  const s = d.sections.find((x) => x.id === sectionId)
  if (s) s.items = s.items.filter((i) => i.id !== itemId)
}
export function moveItem(d: ProfileDoc, sectionId: string, itemId: string, by: -1 | 1) {
  const s = d.sections.find((x) => x.id === sectionId)
  if (!s) return
  const i = s.items.findIndex((x) => x.id === itemId)
  const j = i + by
  if (i < 0 || j < 0 || j >= s.items.length) return
  ;[s.items[i], s.items[j]] = [s.items[j], s.items[i]]
}

export const entryKindOf = (k: SectionKind) => SECTION_ENTRIES[k]
