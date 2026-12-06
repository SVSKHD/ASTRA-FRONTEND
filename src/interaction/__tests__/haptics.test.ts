import { haptic, setHaptics } from '../device'

const ua = (s: string) => Object.defineProperty(navigator, 'userAgent', { value: s, configurable: true })
const touch = (on: boolean) => (window.matchMedia = ((q: string) => ({ matches: on && q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia)
const wait = () => new Promise((r) => setTimeout(r, 60))

describe('haptics', () => {
  afterEach(() => {
    setHaptics(true)
    delete (navigator as { vibrate?: unknown }).vibrate
  })

  it('Android: vibrates briefly', async () => {
    touch(true)
    ua('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile')
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    await wait()
    haptic(8)
    expect(vibrate).toHaveBeenCalledWith(8)
  })

  it('iPhone: toggles a hidden native switch, and the app never sees that click', async () => {
    touch(true)
    ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1')
    const seen = vi.fn()
    document.addEventListener('click', seen)
    await wait()
    haptic()
    const sw = document.querySelector<HTMLInputElement>('input[type=checkbox][switch]')
    expect(sw).toBeTruthy()
    expect(sw!.checked).toBe(true)
    expect(sw!.closest('label')!.style.display).toBe('none')
    expect(seen).not.toHaveBeenCalled()
    document.removeEventListener('click', seen)
  })

  it('one touch never buzzes twice (50 ms)', async () => {
    touch(true)
    ua('Android Chrome')
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    await wait()
    haptic()
    haptic()
    expect(vibrate).toHaveBeenCalledTimes(1)
    await wait()
    haptic()
    expect(vibrate).toHaveBeenCalledTimes(2)
  })

  it('off in Settings, and never on a desktop', async () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    touch(true)
    setHaptics(false)
    await wait()
    haptic()
    expect(vibrate).not.toHaveBeenCalled()
    setHaptics(true)
    touch(false)
    await wait()
    haptic()
    expect(vibrate).not.toHaveBeenCalled()
  })
})
