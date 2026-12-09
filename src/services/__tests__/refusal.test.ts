import { describe, expect, it } from 'vitest'
import { refusal } from '../approvals'

describe('refusal', () => {
  it('explains a key Aureon does not know instead of "not editable"', () => {
    // Aureon: 404 {code: 'unknown_key', detail: 'not an editable setting'}
    expect(refusal({ code: 'unknown_key', message: 'not an editable setting' }, 'x')).toMatch(/no setting with that name/)
    const t = refusal({ message: "Setting 'MY_NEW_KEY' is not editable" }, 'x')
    expect(t).toMatch(/no setting with that name/)
    expect(t).not.toMatch(/MY_NEW_KEY/)
  })
  it('keeps known codes and other messages', () => {
    expect(refusal({ code: 'reauth_failed', message: 'nope' }, 'x')).toBe('That password was not accepted.')
    expect(refusal({ message: 'Value must be a URL' }, 'x')).toBe('Value must be a URL')
    expect(refusal({}, 'fallback')).toBe('fallback')
  })
})
