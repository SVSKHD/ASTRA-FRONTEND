import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import catalogue from '../data/exercises.json'
import movements from '../three/movements.json'
import { coverage, hasMovement, loadMovement, MUSCLE_REGION, assetUrl, type Manifest } from '../three/registry'
import { MUSCLES } from '../types'

const root = path.resolve(__dirname, '../../../../public/fitness3d/v1')
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')) as Manifest
const ids = (catalogue as { items: { id: string }[] }).items.map((i) => i.id)
const reg = movements as unknown as { version: number; assets: string; clips: Record<string, [number, number]>; exercises: Record<string, string> }

describe('3D movement registry', () => {
  it('maps every catalogue exercise, and only catalogue exercises, to a clip', () => {
    expect(Object.keys(reg.exercises).sort()).toEqual([...ids].sort())
    for (const clip of Object.values(reg.exercises)) expect(reg.clips[clip], clip).toBeTruthy()
    // every listed clip is used
    expect(new Set(Object.values(reg.exercises)).size).toBe(Object.keys(reg.clips).length)
  })

  it('every clip it names was built, with its equipment, a still and a content hash', () => {
    for (const clip of Object.keys(reg.clips)) {
      const c = manifest.clips[clip]
      expect(c, clip).toBeTruthy()
      expect(c.hash, clip).toMatch(/^[0-9a-f]{16}$/)
      expect(fs.existsSync(path.join(root, 'clips', `${clip}.glb`)), clip).toBe(true)
      expect(fs.existsSync(path.join(root, 'stills', `${clip}.webp`)), `still for ${clip}`).toBe(true)
      for (const e of c.equipment) expect(fs.existsSync(path.join(root, 'equipment', `${e.model}.glb`)), e.model).toBe(true)
      expect(c.contact_error_cm ?? 0, clip).toBeLessThan(1) // feet / hands stay planted within a centimetre
      expect(c.title.length, clip).toBeGreaterThan(2) // the viewer names the movement
    }
  })

  it('the asset folder matches the registry', () => {
    expect(assetUrl('x')).toContain(reg.assets)
  })

  it('the figure has a region for every catalogue muscle, on both sides where paired', () => {
    const regions = new Set(Object.values(manifest.regions).filter(Boolean))
    for (const m of MUSCLES) expect(regions.has(m), m).toBe(true)
    expect(Object.keys(MUSCLE_REGION).sort()).toEqual([...MUSCLES].sort())
  })

  it('finds the movement for catalogue refs only', async () => {
    expect(hasMovement('cat:Barbell_Squat')).toBe(true)
    expect(hasMovement('custom:42')).toBe(false)
    expect((await loadMovement('cat:Barbell_Squat'))?.clip).toBe('squat') // hand-made for this exercise
    expect((await loadMovement('cat:3_4_Sit-Up'))?.clip).toBe('situp_34')
    expect(await loadMovement('custom:42')).toBeNull()
    expect(await loadMovement('cat:Not_In_The_Catalogue')).toBeNull()
  })

  it('coverage counts the catalogue against the registry', async () => {
    const c = await coverage(ids)
    expect(c).toEqual({ catalogue: ids.length, withMovement: ids.length, clips: Object.keys(reg.clips).length })
    expect((await coverage([...ids, 'Someone_Elses'])).withMovement).toBe(ids.length)
  })
})
