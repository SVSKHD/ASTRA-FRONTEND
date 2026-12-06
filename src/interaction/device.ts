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
  /** the browser can vibrate (Android Chrome); iOS Safari has no vibration API (see haptic) */
  vibrate: () => typeof globalThis.navigator?.vibrate === 'function',
}

let enabled = true
/** Settings → Haptic feedback */
export function setHaptics(on: boolean) {
  enabled = on
}

/**
 * iPhone: Safari has no vibration API, but since iOS 18 it plays the system haptic when a
 * native switch (<input type="checkbox" switch>) is toggled during a touch. A hidden one,
 * toggled through its label, gives the same light tap native apps use. Older iOS: nothing.
 * Its click events stop at the label, so app listeners never see them.
 */
let iosSwitch: HTMLLabelElement | null = null
function iosTap() {
  if (!iosSwitch) {
    const label = document.createElement('label')
    label.setAttribute('aria-hidden', 'true')
    label.style.display = 'none'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.tabIndex = -1
    label.appendChild(input)
    label.addEventListener('click', (e) => e.stopPropagation())
    input.addEventListener('click', (e) => e.stopPropagation())
    document.body.appendChild(label)
    iosSwitch = label
  }
  iosSwitch.click()
}

let last = 0
/**
 * A light haptic tap on touch devices: Android vibrates, iPhone (iOS 18+) plays the system
 * tick. Call it from inside the touch handler (the browsers require a user gesture). Two calls
 * within 50 ms make one tap, so a control and its action never buzz twice.
 */
export function haptic(ms = 8) {
  if (!enabled || !device.touch()) return
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (now - last < 50) return
  last = now
  try {
    if (device.vibrate()) navigator.vibrate(ms)
    else if (device.ios()) iosTap()
  } catch {
    /* blocked by the browser */
  }
}
