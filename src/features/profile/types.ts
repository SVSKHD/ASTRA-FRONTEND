/** The profile document, as Aureon validates it (Aureon docs/53-profile.md). */
export type Visibility = 'public' | 'private'
export type Size = 's' | 'm' | 'l' | 'w'
export type EntryKind = 'work' | 'business' | 'project' | 'education' | 'certification' | 'skill' | 'research' | 'achievement' | 'personal'
export type SectionKind =
  | 'about' | 'glance' | 'experience' | 'businesses' | 'projects' | 'skills' | 'education' | 'certifications'
  | 'achievements' | 'research' | 'learning' | 'interests' | 'links' | 'custom'
export type LinkKind = 'github' | 'linkedin' | 'website' | 'email' | 'phone' | 'x' | 'youtube' | 'other'

export interface Link { id: string; label: string; url: string; kind: LinkKind; visibility: Visibility }
export interface Fact { k: string; v: string }
export interface FlowStep { label: string; tech: string }
export interface Item { id: string; title: string; body: string; tag: string; visibility: Visibility }
export interface Hero {
  name: string
  headline: string
  roles: string[]
  summary: string
  location: string
  photo: string | null
  links: Link[]
  ticker: string[]
}
export interface SkillGroup { id: string; name: string; items: string[]; visibility: Visibility }
export interface Entry {
  id: string
  kind: EntryKind
  title: string
  org: string
  role: string
  summary: string
  bullets: string[]
  tech: string[]
  start: string | null
  end: string | null
  ongoing: boolean
  dates_text: string
  location: string
  logo: string | null
  images: string[]
  links: Link[]
  related: string[]
  facts: Fact[]
  flow: FlowStep[]
  flow_label: string
  visibility: Visibility
  featured: boolean
}
export interface Section {
  id: string
  kind: SectionKind
  title: string
  size: Size
  visibility: Visibility
  collapsed: boolean
  body: string
  items: Item[]
  order: string[]
}
export interface ProfileDoc { schema: 1; hero: Hero; sections: Section[]; entries: Entry[]; skills: SkillGroup[] }

export interface PublicProfile { handle: string; document: ProfileDoc; published_at: string | null }
export interface OwnedProfile {
  handle: string
  is_primary: boolean
  draft: ProfileDoc
  published: ProfileDoc | null
  version: number
  source: string
  has_unpublished: boolean
  updated_at: string
  published_at: string | null
}
export type ProfileView = 'portfolio' | 'timeline'
