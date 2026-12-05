/**
 * A tiny damped-spring integrator for UI motion (semi-implicit Euler, fixed sub-steps).
 * Interruptible by design: changing `target` keeps the current value and velocity.
 */
export interface SpringOpts {
  /** higher = snappier */
  stiffness: number
  /** higher = less bounce */
  damping: number
  /** settle when |x - target| and |v| fall below these */
  restDelta?: number
  restSpeed?: number
}
export class Spring {
  value: number
  velocity = 0
  target: number
  constructor(
    v: number,
    public opts: SpringOpts,
  ) {
    this.value = v
    this.target = v
  }
  /** advance by dt seconds; returns true while still moving */
  step(dt: number): boolean {
    const { stiffness: k, damping: c, restDelta = 0.2, restSpeed = 2 } = this.opts
    const n = Math.max(1, Math.ceil(dt / (1 / 240)))
    const h = dt / n
    for (let i = 0; i < n; i++) {
      const a = -k * (this.value - this.target) - c * this.velocity
      this.velocity += a * h
      this.value += this.velocity * h
    }
    if (Math.abs(this.value - this.target) < restDelta && Math.abs(this.velocity) < restSpeed) {
      this.value = this.target
      this.velocity = 0
      return false
    }
    return true
  }
  /** jump without animating */
  set(v: number) {
    this.value = this.target = v
    this.velocity = 0
  }
}
