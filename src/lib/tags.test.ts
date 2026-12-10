import { describe, expect, it } from 'vitest'
import { cleanTag } from './tags'

describe('cleanTag', () => {
  it('trims, drops leading # and squeezes spaces', () => {
    expect(cleanTag('  #Future   platform ')).toBe('Future platform')
    expect(cleanTag('##ops')).toBe('ops')
  })
  it('gives nothing for an empty name', () => {
    expect(cleanTag('   ')).toBe('')
    expect(cleanTag('#')).toBe('')
  })
  it('reuses an existing tag in another case', () => {
    expect(cleanTag('AQUAKART', ['aquakart', 'work'])).toBe('aquakart')
  })
  it('caps the length', () => {
    expect(cleanTag('x'.repeat(50)).length).toBe(32)
  })
})
