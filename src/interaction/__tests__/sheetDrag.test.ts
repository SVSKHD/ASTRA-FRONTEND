import { describe, expect, it } from 'vitest'
import { rubber } from '../sheetDrag'

describe('sheet drag', () => {
  it('resists past the end and never goes beyond its limit', () => {
    expect(rubber(0)).toBe(0)
    expect(rubber(40)).toBe(20)
    expect(rubber(400)).toBeLessThan(40)
    expect(rubber(4000)).toBeLessThan(40)
    expect(rubber(10)).toBeGreaterThan(rubber(5))
  })
})
