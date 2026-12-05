/** Device capabilities the interaction layer adapts to. Read once; cheap to call. */
const mq = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches

export const device = {
  /** a mouse or trackpad that can hover (not a touchscreen) */
  hover: () => mq('(hover: hover) and (pointer: fine)'),
  /** a coarse pointer (finger) is the primary input */
  touch: () => mq('(pointer: coarse)'),
  /** the OS asks for reduced motion */
  reducedMotion: () => mq('(prefers-reduced-motion: reduce)'),
  /** installed to the home screen (iOS standalone or display-mode: standalone) */
  standalone: () => mq('(display-mode: standalone)') || (globalThis.navigator as Navigator & { standalone?: boolean })?.standalone === true,
  /** iOS/iPadOS WebKit (all iOS browsers) */
  ios: () => {
    const n = globalThis.navigator
    return !!n && (/iP(hone|ad|od)/.test(n.userAgent) || (n.platform === 'MacIntel' && n.maxTouchPoints > 1))
  },
  /** the browser can vibrate (Android Chrome); iOS Safari has no web haptics API */
  vibrate: () => typeof globalThis.navigator?.vibrate === 'function',
}

/**
 * Light haptic tick where the platform genuinely supports it. iOS has no web haptics API,
 * so nothing is simulated there.
 */
export function haptic(ms = 8) {
  if (device.vibrate() && device.touch()) {
    try {
      navigator.vibrate(ms)
    } catch {
      /* blocked by the browser */
    }
  }
}
