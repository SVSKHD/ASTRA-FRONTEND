import { Spring } from '../spring'

const run = (s: Spring, sec: number) => {
  let t = 0
  while (t < sec && s.step(1 / 60)) t += 1 / 60
  return t
}

describe('Spring', () => {
  it('settles exactly on the target', () => {
    const s = new Spring(0, { stiffness: 520, damping: 34 })
    s.target = 100
    const t = run(s, 3)
    expect(s.value).toBe(100)
    expect(s.velocity).toBe(0)
    expect(t).toBeLessThan(1)
  })

  it('keeps position and velocity when retargeted mid-flight (no jump)', () => {
    const s = new Spring(0, { stiffness: 520, damping: 34 })
    s.target = 200
    for (let i = 0; i < 6; i++) s.step(1 / 60)
    const at = s.value
    const v = s.velocity
    expect(v).toBeGreaterThan(0)
    s.target = 50 // rapid second tap
    expect(s.value).toBe(at)
    s.step(1 / 60)
    // continues from where it was, decelerating, not teleporting
    expect(Math.abs(s.value - at)).toBeLessThan(Math.abs(v) / 60 + 1)
    run(s, 3)
    expect(s.value).toBe(50)
  })

  it('is frame-rate independent', () => {
    const a = new Spring(0, { stiffness: 380, damping: 30 })
    const b = new Spring(0, { stiffness: 380, damping: 30 })
    a.target = b.target = 80
    for (let i = 0; i < 12; i++) a.step(1 / 120)
    for (let i = 0; i < 6; i++) b.step(1 / 60)
    expect(Math.abs(a.value - b.value)).toBeLessThan(0.5)
  })

  it('set() jumps without motion', () => {
    const s = new Spring(0, { stiffness: 520, damping: 34 })
    s.set(42)
    expect(s.step(1 / 60)).toBe(false)
    expect(s.value).toBe(42)
  })
})
