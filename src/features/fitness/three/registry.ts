/**
 * The 3D movement registry (versioned): which exercise plays which clip, from which camera
 * angle, and whether that clip has been reviewed. Equipment, attachment points and clip
 * timing come from the asset manifest the build writes (public/fitness3d/v1/manifest.json).
 *
 * No three.js here: this module is in the main bundle so the app can decide cheaply whether
 * an exercise has a 3D movement before loading the engine.
 *
 * Review: every clip ships as a draft. A person marks it reviewed (Fitness settings → 3D
 * movements) after checking technique and muscles; the review is stored with the clip's
 * content hash, so a rebuilt clip needs a new review. Only reviewed clips appear in the app.
 */
import data from './movements.json'
import type { Muscle } from '../types'

export interface Movement {
  clip: string
  /** catalogue ids (without the `cat:` prefix) this clip shows exactly */
  exercises: string[]
  /** default camera: [azimuth, elevation] in degrees; 0 = facing the figure, 90 = its left side */
  camera?: [number, number]
}
export interface ManifestClip {
  frames: number
  duration: number
  title: string
  /** camera look-at point (three.js axes) */
  target: [number, number, number]
  /** seconds into the clip of the hardest point of the rep */
  peak?: number
  equipment: { model: string; node: string; bone: string | null }[]
  hash?: string
  contact_error_cm?: number
}
export interface Manifest {
  version: number
  fps: number
  bones: string[]
  muscles: string[]
  regions: Record<string, string | null>
  clips: Record<string, ManifestClip>
  equipment: string[]
  hash?: Record<string, string>
}
export interface Review {
  /** the clip's content hash when it was reviewed */
  hash: string
  at: string
  ok: boolean
  note?: string
}

export const REGISTRY_VERSION: number = data.version
export const MOVEMENTS: Movement[] = data.movements as Movement[]
const BY_EXERCISE = new Map<string, Movement>()
for (const m of MOVEMENTS) for (const e of m.exercises) BY_EXERCISE.set(e, m)

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${data.assets}${path}`
}
export function stillUrl(clip: string): string {
  return assetUrl(`stills/${clip}.webp`)
}

let manifest: Promise<Manifest> | null = null
/** the asset manifest (bones, clips, equipment, content hashes); fetched once */
export function loadManifest(): Promise<Manifest> {
  if (!manifest) {
    manifest = fetch(assetUrl('manifest.json'), { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`3D assets unavailable (${r.status})`)
      return r.json() as Promise<Manifest>
    })
    manifest.catch(() => (manifest = null))
  }
  return manifest
}

/** catalogue ref (`cat:Barbell_Squat`) → its movement; custom exercises never have one */
export function movementFor(ref: string): Movement | null {
  return ref.startsWith('cat:') ? (BY_EXERCISE.get(ref.slice(4)) ?? null) : null
}

/** a review exists and approved the clip (the hash is checked again once the manifest loads) */
export function isApproved(m: Movement | null, reviews: Record<string, Review> | undefined): boolean {
  return !!m && !!reviews?.[m.clip]?.ok
}
export function reviewMatches(r: Review | undefined, hash: string | undefined): boolean {
  return !!r && r.ok && !!hash && r.hash === hash
}

/** muscle → body region, shown next to each highlighted muscle */
export const MUSCLE_REGION: Record<Muscle, string> = {
  chest: 'Chest', shoulders: 'Shoulders', biceps: 'Arms', triceps: 'Arms', forearms: 'Arms',
  lats: 'Back', 'middle back': 'Back', 'lower back': 'Back', traps: 'Back', neck: 'Neck',
  abdominals: 'Core', quadriceps: 'Legs', hamstrings: 'Legs', glutes: 'Legs', calves: 'Legs',
  adductors: 'Legs', abductors: 'Legs',
}

export interface Coverage {
  catalogue: number
  withClip: number
  reviewed: number
  draft: number
  clips: number
}
/** reviewed coverage counts only clips whose review matches the current asset hash */
export function coverage(catalogueSize: number, reviews: Record<string, Review> | undefined, manifest?: Manifest | null): Coverage {
  let reviewed = 0
  let withClip = 0
  for (const m of MOVEMENTS) {
    withClip += m.exercises.length
    const r = reviews?.[m.clip]
    if (manifest ? reviewMatches(r, manifest.clips[m.clip]?.hash) : !!r?.ok) reviewed += m.exercises.length
  }
  return { catalogue: catalogueSize, withClip, reviewed, draft: withClip - reviewed, clips: MOVEMENTS.length }
}
