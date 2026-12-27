/**
 * An approval's `artifact` is what will be posted. The contract leaves it untyped, so it is read
 * here with checks: anything that doesn't have the known shape is null and the screen shows the
 * raw record instead of guessing.
 */
export interface ArtifactMedia {
  assetId: string
  sha256: string
  bytes: number | null
  mediaType: string
}
export interface ArtifactDestination {
  accountId: string
  platform: string
  username: string
  postType: string
  title: string
  caption: string
  options: [string, string][]
  media: ArtifactMedia[]
}
export interface Artifact {
  revision: number
  video: ArtifactMedia | null
  cover: ArtifactMedia | null
  destinations: ArtifactDestination[]
}
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null)
const str = (x: unknown): x is string => typeof x === 'string'

function media(x: unknown): ArtifactMedia | null {
  const m = obj(x)
  return m && str(m.assetId) && str(m.sha256) && str(m.mediaType) ? { assetId: m.assetId, sha256: m.sha256, mediaType: m.mediaType, bytes: typeof m.bytes === 'number' ? m.bytes : null } : null
}
const say = (v: unknown) => (v === true ? 'Yes' : v === false ? 'No' : str(v) ? v : JSON.stringify(v))

export function readArtifact(raw: unknown): Artifact | null {
  const a = obj(raw)
  if (!a || typeof a.revision !== 'number' || !Array.isArray(a.destinations) || !a.destinations.length) return null
  const video = media(a.video)
  const cover = media(a.cover)
  if ((a.video && !video) || (a.cover && !cover)) return null
  const destinations: ArtifactDestination[] = []
  for (const x of a.destinations) {
    const d = obj(x)
    const options = obj(d?.options)
    if (!d || !options || !Array.isArray(d.media) || ![d.accountId, d.platform, d.username, d.postType, d.title, d.caption].every(str)) return null
    const files = d.media.map(media)
    if (files.some((f) => !f)) return null
    destinations.push({
      accountId: d.accountId as string, platform: d.platform as string, username: d.username as string, postType: d.postType as string,
      title: d.title as string, caption: d.caption as string, media: files as ArtifactMedia[],
      options: Object.entries(options).map(([k, v]) => [k, say(v)]),
    })
  }
  return { revision: a.revision, video, cover, destinations }
}

export type Platform = 'instagram' | 'threads' | 'youtube'
export const PLATFORM: Record<Platform, { label: string; types: string[] }> = {
  instagram: { label: 'Instagram', types: ['reel', 'image', 'carousel', 'story'] },
  threads: { label: 'Threads', types: ['text', 'image', 'video', 'carousel'] },
  youtube: { label: 'YouTube', types: ['video', 'short'] },
}
export const platformLabel = (p: string) => PLATFORM[p as Platform]?.label ?? p
/** posts the project's own video when no files are picked */
export const usesVideo = (type: string) => ['reel', 'video', 'short', 'story'].includes(type)
export const OPTION: Record<string, string> = {
  share_to_feed: 'Share to feed', made_for_kids: 'Made for kids', privacy: 'Who can see it', synthetic_media: 'Made or altered with AI',
  category_id: 'Category', tags: 'Tags', notify_subscribers: 'Notify subscribers',
}
