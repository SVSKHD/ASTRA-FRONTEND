import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import catalogue from '../data/exercises.json'
import movements from '../three/movements.json'
import { coverage, isApproved, MOVEMENTS, MUSCLE_REGION, movementFor, reviewMatches, type Manifest } from '../three/registry'
import { MUSCLES } from '../types'

const root = path.resolve(__dirname, '../../../../public/fitness3d/v1')
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')) as Manifest
const ids = new Set((catalogue as { items: { id: string }[] }).items.map((i) => i.id))

describe('3D movement registry', () => {
  it('maps only real catalogue exercises, each to one clip', () => {
    const seen = new Set<string>()
    for (const m of MOVEMENTS)
      for (const e of m.exercises) {
        expect(ids.has(e), e).toBe(true)
        expect(seen.has(e), `${e} mapped twice`).toBe(false)
        seen.add(e)
      }
  })

  it('every clip it names was built, with its equipment and a content hash', () => {
    for (const m of MOVEMENTS) {
      const c = manifest.clips[m.clip]
      expect(c, m.clip).toBeTruthy()
      expect(c.hash, m.clip).toMatch(/^[0-9a-f]{16}$/)
      expect(fs.existsSync(path.join(root, 'clips', `${m.clip}.glb`))).toBe(true)
      expect(fs.existsSync(path.join(root, 'stills', `${m.clip}.webp`)), `still for ${m.clip}`).toBe(true)
      for (const e of c.equipment) expect(fs.existsSync(path.join(root, 'equipment', `${e.model}.glb`)), e.model).toBe(true)
      expect(c.contact_error_cm ?? 0).toBeLessThan(1) // feet / hands stay planted within a centimetre
    }
  })

  it('the figure has a region for every catalogue muscle, on both sides where paired', () => {
    const regions = new Set(Object.values(manifest.regions).filter(Boolean))
    for (const m of MUSCLES) expect(regions.has(m), m).toBe(true)
    expect(Object.keys(MUSCLE_REGION).sort()).toEqual([...MUSCLES].sort())
  })

  it('finds the movement for catalogue refs only', () => {
    expect(movementFor('cat:Barbell_Squat')?.clip).toBe('squat')
    expect(movementFor('cat:Barbell_Full_Squat')).toBeNull() // deeper squat: not the same movement
    expect(movementFor('custom:42')).toBeNull()
  })

  it('shows a clip only after an approving review of the same bytes', () => {
    const squat = movementFor('cat:Barbell_Squat')
    const hash = manifest.clips.squat.hash!
    expect(isApproved(squat, {})).toBe(false)
    expect(isApproved(squat, { squat: { hash, at: '2026-01-01T00:00:00Z', ok: false, note: 'knees' } })).toBe(false)
    expect(isApproved(squat, { squat: { hash, at: '2026-01-01T00:00:00Z', ok: true } })).toBe(true)
    expect(reviewMatches({ hash, at: '', ok: true }, hash)).toBe(true)
    expect(reviewMatches({ hash: 'old', at: '', ok: true }, hash)).toBe(false) // rebuilt since
    expect(reviewMatches(undefined, hash)).toBe(false)
  })

  it('coverage counts reviewed exercises only, never claims the catalogue', () => {
    const none = coverage(897, {}, manifest)
    expect(none).toMatchObject({ catalogue: 897, reviewed: 0, clips: movements.movements.length })
    expect(none.withClip).toBeLessThan(897)
    const one = coverage(897, { squat: { hash: manifest.clips.squat.hash!, at: '', ok: true } }, manifest)
    expect(one.reviewed).toBe(1)
    const stale = coverage(897, { squat: { hash: 'stale', at: '', ok: true } }, manifest)
    expect(stale.reviewed).toBe(0)
  })
})
