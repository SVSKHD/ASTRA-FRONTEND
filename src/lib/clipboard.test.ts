import { copyText } from './clipboard'

describe('copyText', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete (globalThis as { ClipboardItem?: unknown }).ClipboardItem
  })

  it('writes a value it already has', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    expect(await copyText('abc')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc')
  })

  it('starts the write at once for a value still on its way (iPhone needs it in the tap)', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { write, writeText: vi.fn() }, configurable: true })
    ;(globalThis as { ClipboardItem?: unknown }).ClipboardItem = class {
      constructor(public items: Record<string, Promise<Blob>>) {}
    }
    let give!: (v: string) => void
    const later = new Promise<string>((r) => (give = r))
    const p = copyText(later)
    // called synchronously, before the value exists
    expect(write).toHaveBeenCalledTimes(1)
    give('sk-123')
    expect(await p).toBe(true)
    const item = write.mock.calls[0][0][0] as { items: Record<string, Promise<Blob>> }
    expect(await (await item.items['text/plain']).text()).toBe('sk-123')
  })

  it('reports failure when the value never comes (wrong password)', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn() }, configurable: true })
    expect(await copyText(Promise.reject(new Error('refused')))).toBe(false)
  })
})
