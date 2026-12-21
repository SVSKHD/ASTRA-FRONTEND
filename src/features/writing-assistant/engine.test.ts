import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useSettings } from '@/stores/settings'
import { useAuth } from '@/stores/auth'
import { writingService } from '@/services/writingAssistant'
import { isAutocorrect, useWriting } from './engine'
import { WritingError } from './types'

const flush = async (ms = 400) => {
  await vi.advanceTimersByTimeAsync(ms)
  await nextTick()
}

async function setup() {
  setActivePinia(createPinia())
  const s = useSettings()
  s.s.writingOn = true
  const w = useWriting()
  await flush(200)
  expect(w.cfg.state).toBe('ready')
  return { w, s }
}
function textarea(value: string) {
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = ''
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('writing assistant engine', () => {
  it('finds suggestions without changing the text (no mutation before approval)', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw the frontend intergration.')
    const onInput = vi.fn()
    el.addEventListener('input', onInput)
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    expect(w.counts.f1).toBe(2)
    expect(el.value).toBe('Please reveiw the frontend intergration.')
    // opening, closing and dismissing never edit either
    const first = w.firstSuggestion('f1')!
    w.openSuggestion(first)
    expect(w.current?.original).toBe('reveiw')
    w.closePopover()
    expect(el.value).toBe('Please reveiw the frontend intergration.')
    expect(onInput).not.toHaveBeenCalled()
  })

  it('Accept applies only that one correction, through the input path', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw the frontend intergration.')
    const seen: string[] = []
    el.addEventListener('input', () => seen.push(el.value))
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    w.openSuggestion(s)
    expect(w.accept(s.id)).toBe(true)
    expect(el.value).toBe('Please review the frontend intergration.')
    expect(seen.at(-1)).toBe('Please review the frontend intergration.') // the editor's own handler saw it
    expect(w.counts.f1).toBe(1) // the other one is still offered, at its new place
    expect(w.firstSuggestion('f1')?.original).toBe('intergration')
  })

  it('refuses an outdated suggestion and keeps the text', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    w.openSuggestion(s)
    el.value = 'Please reveiw it now' // edited after the check (same word, paragraph changed)
    expect(w.accept(s.id)).toBe(false)
    expect(el.value).toBe('Please reveiw it now')
  })

  it('Undo reverts only the accepted change and keeps other edits', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it.\nSecond line here')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    w.openSuggestion(s)
    w.accept(s.id)
    expect(el.value).toBe('Please review it.\nSecond line here')
    el.value = 'Please review it.\nSecond line here, edited'
    expect(w.undo({ editor: 'f1', start: 7, before: 'reveiw', after: 'review' })).toBe(true)
    expect(el.value).toBe('Please reveiw it.\nSecond line here, edited')
  })

  it('dismissed suggestions stay hidden while the text is unchanged', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    w.openSuggestion(s)
    w.dismiss(s.id)
    expect(el.value).toBe('Please reveiw it')
    expect(w.counts.f1).toBe(0)
    el.dispatchEvent(new Event('input')) // re-render with the same text
    expect(w.counts.f1).toBe(0)
  })

  it('a dismissed suggestion stays dismissed after accepting another in the same paragraph', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw the frontend intergration.')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const first = w.firstSuggestion('f1')!
    w.openSuggestion(first)
    w.dismiss(first.id) // reveiw
    const second = w.firstSuggestion('f1')!
    expect(second.original).toBe('intergration')
    w.openSuggestion(second)
    w.accept(second.id)
    expect(el.value).toBe('Please reveiw the frontend integration.')
    expect(w.counts.f1).toBe(0)
  })

  it('handles emoji and Telugu without shifting offsets', async () => {
    const { w } = await setup()
    const el = textarea('🚀🚀 తెలుగు notes: please reveiw')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    expect(el.value.slice(s.absStart, s.absEnd)).toBe('reveiw')
    w.openSuggestion(s)
    w.accept(s.id)
    expect(el.value).toBe('🚀🚀 తెలుగు notes: please review')
  })

  it('does not accept while an IME is composing', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    const s = w.firstSuggestion('f1')!
    w.openSuggestion(s)
    el.dispatchEvent(new Event('compositionstart'))
    expect(w.accept(s.id)).toBe(false)
    expect(el.value).toBe('Please reveiw it')
  })

  it('shares one request for the same paragraph and caches it', async () => {
    const { w } = await setup()
    const spy = vi.spyOn(writingService, 'suggest')
    const a = textarea('Please reveiw it')
    const b = textarea('Please reveiw it')
    w.register(a, { id: 'a' })
    w.register(b, { id: 'b' })
    w.checkNow('a')
    w.checkNow('b')
    await flush()
    expect(w.counts.a).toBe(1)
    expect(w.counts.b).toBe(1)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('latest request wins: an older one is cancelled', async () => {
    const { w } = await setup()
    const signals: AbortSignal[] = []
    vi.spyOn(writingService, 'suggest').mockImplementation(async (req, signal) => {
      signals.push(signal!)
      await new Promise((r) => setTimeout(r, 100))
      if (signal?.aborted) throw new WritingError('aborted', 'x')
      return { provider: 'mock', model: 'm', suggestions: [{ segment: 's0', start: 0, end: 3, original: req.segments[0].text.slice(0, 3), replacement: 'X', category: 'spelling', explanation: '' }] }
    })
    const el = textarea('abc first text')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    el.value = 'xyz second text'
    w.checkNow('f1')
    await flush(400)
    expect(signals[0].aborted).toBe(true)
    expect(w.firstSuggestion('f1')?.original).toBe('xyz')
  })

  it('rate limits and offline errors never touch the text', async () => {
    const { w } = await setup()
    vi.spyOn(writingService, 'suggest').mockRejectedValue(new WritingError('rate', 'Too many checks for now', 30_000))
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    expect(el.value).toBe('Please reveiw it')
    expect(w.counts.f1).toBe(0)
  })

  it('a server without the endpoint is reported as unsupported', async () => {
    setActivePinia(createPinia())
    vi.spyOn(writingService, 'config').mockRejectedValue(new WritingError('unsupported', 'Not available on this Aureon server yet'))
    useSettings().s.writingOn = true
    const w = useWriting()
    await flush(100)
    expect(w.cfg.state).toBe('unsupported')
    expect(w.usable).toBe(false)
  })

  it('unmounting cancels the request in flight', async () => {
    const { w } = await setup()
    let sig: AbortSignal | undefined
    vi.spyOn(writingService, 'suggest').mockImplementation(async (_r, s) => {
      sig = s
      await new Promise((r) => setTimeout(r, 500))
      return { provider: 'mock', model: 'm', suggestions: [] }
    })
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush(10)
    w.unregister('f1')
    expect(sig?.aborted).toBe(true)
    await flush(600)
  })

  it('switching account clears suggestions and caches', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    expect(w.counts.f1).toBe(1)
    useAuth().user = { email: 'someone-else@x.io', role: 'user', last: '' }
    await flush(50)
    expect(w.counts.f1).toBe(0)
    expect(w._cache.size).toBe(0)
  })

  it('turning it off clears every underline', async () => {
    const { w, s } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1' })
    w.checkNow('f1')
    await flush()
    s.s.writingOn = false
    await flush(10)
    expect(w.counts.f1).toBe(0)
    expect(document.querySelector('.wa-mark')).toBeNull()
  })

  it('keeps Markdown code untouched', async () => {
    const { w } = await setup()
    const el = textarea('Run `teh` here and fix teh word')
    w.register(el, { id: 'md', format: 'markdown' })
    w.checkNow('md')
    await flush()
    expect(w.counts.md).toBe(1)
    const s = w.firstSuggestion('md')!
    expect(s.absStart).toBe(el.value.lastIndexOf('teh'))
  })

  it('a suppressed duplicate (from Bubbles) is not shown twice', async () => {
    const { w } = await setup()
    const el = textarea('Please reveiw it')
    w.register(el, { id: 'f1', suppress: (s) => s.original.toLowerCase() === 'reveiw' })
    w.checkNow('f1')
    await flush()
    expect(w.counts.f1).toBe(0)
  })
})

describe('start-up', () => {
  it('creates the store with the assistant off (the default) without errors', () => {
    setActivePinia(createPinia())
    expect(useSettings().s.writingOn).toBe(false)
    const w = useWriting()
    expect(w.on).toBe(false)
    expect(w.cfg.state).toBe('unknown')
  })
})

describe('rich text editors', () => {
  it('replaces the exact range and keeps formatting; no markup is added', async () => {
    const { w } = await setup()
    const root = document.createElement('div')
    root.contentEditable = 'true'
    root.innerHTML = '<p>Please <b>reveiw</b> the <a href="https://x.io">intergration</a> docs</p><pre>teh code</pre><ul><li>an item</li></ul>'
    document.body.appendChild(root)
    const before = root.innerHTML
    w.register(root, { id: 'r1' })
    w.checkNow('r1')
    await flush()
    expect(root.innerHTML).toBe(before) // decoration never edits the document
    const list = [w.firstSuggestion('r1')!]
    expect(list[0].original).toBe('reveiw')
    expect(w.counts.r1).toBe(2) // code blocks are skipped
    w.openSuggestion(list[0])
    expect(w.accept(list[0].id)).toBe(true)
    expect(root.innerHTML).toBe('<p>Please <b>review</b> the <a href="https://x.io">intergration</a> docs</p><pre>teh code</pre><ul><li>an item</li></ul>')
    const next = w.firstSuggestion('r1')!
    w.openSuggestion(next)
    w.accept(next.id)
    expect(root.querySelector('a')?.outerHTML).toBe('<a href="https://x.io">integration</a>')
  })
})

describe('/autocorrect', () => {
  const type = (el: HTMLTextAreaElement | HTMLInputElement, add: string, key?: string) => {
    if (key) {
      el.value += add
      el.setSelectionRange(el.value.length, el.value.length)
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      return
    }
    el.value += add
    el.setSelectionRange(el.value.length, el.value.length)
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: add.slice(-1) }))
  }

  it('recognises the command and near misses, nothing else', () => {
    for (const w of ['autocorrect', 'AutoCorrect', 'autocorrcet', 'autocorect', 'correct']) expect(isAutocorrect(w), w).toBe(true)
    for (const w of ['auto', 'correction', 'autocomplete', 'notes', 'autocorrectnow']) expect(isAutocorrect(w), w).toBe(false)
  })

  it('Enter after the command corrects every field of that record, then one Undo reverts all', async () => {
    const { w } = await setup()
    const ui = (await import('@/stores/ui')).useUi()
    const toast = vi.spyOn(ui, 'toast')
    const title = textarea('Teh plan for tommorow')
    const body = textarea('Please reveiw the intergration.\n\nWe will recieve it.')
    const other = textarea('Teh other note')
    w.register(title, { id: 'note:n1:title' })
    w.register(body, { id: 'note:n1:body' })
    w.register(other, { id: 'note:n2:body' })
    type(body, ' /autocorrcet', 'Enter')
    await flush()
    expect(title.value).toBe('The plan for tomorrow')
    expect(body.value).toBe('Please review the integration.\n\nWe will receive it.')
    expect(other.value).toBe('Teh other note') // another record is never touched
    const [msg, , undo] = toast.mock.calls.at(-1)!
    expect(msg).toBe('Corrected 5 mistakes')
    ;(undo as () => void)()
    expect(title.value).toBe('Teh plan for tommorow')
    expect(body.value).toBe('Please reveiw the intergration.\n\nWe will recieve it.')
  })

  it('a space after the command works too (phones), and the command text is removed', async () => {
    const { w } = await setup()
    const el = textarea('Teh end')
    w.register(el, { id: 'task:t1:desc' })
    type(el, ' /autocorrect ')
    await flush()
    expect(el.value).toBe('The end')
  })

  it('a paragraph edited while the check was running is left alone', async () => {
    const { w } = await setup()
    const el = textarea('Teh first.\n\nTeh second.')
    w.register(el, { id: 'task:t2:desc' })
    const waiting: (() => void)[] = []
    const real = writingService.suggest.bind(writingService)
    vi.spyOn(writingService, 'suggest').mockImplementation(async (req, sig) => {
      await new Promise<void>((r) => waiting.push(r))
      return real(req, sig)
    })
    const run = w.autocorrect('task:t2:desc')
    await flush(10)
    expect(waiting).toHaveLength(2)
    el.value = 'Teh first.\n\nTeh second, edited.'
    waiting.forEach((r) => r())
    await flush(400)
    await run
    expect(el.value).toBe('The first.\n\nTeh second, edited.')
  })

  it('does nothing while the assistant is off, and says how to turn it on', async () => {
    const { w, s } = await setup()
    const ui = (await import('@/stores/ui')).useUi()
    const toast = vi.spyOn(ui, 'toast')
    s.s.writingOn = false
    await flush(10)
    const el = textarea('Teh end')
    w.register(el, { id: 'task:t3:desc' })
    expect(await w.autocorrect('task:t3:desc')).toBe(0)
    expect(el.value).toBe('Teh end')
    expect(toast.mock.calls.at(-1)![0]).toMatch(/Turn on the writing assistant/)
  })

  it('the New task dialog (two-part ids) corrects its title and description together', async () => {
    const { w } = await setup()
    const t = textarea('Teh title')
    const d = textarea('We will recieve it')
    w.register(t, { id: 'newtask:title' })
    w.register(d, { id: 'newtask:desc' })
    const run = w.autocorrect('newtask:title')
    await flush()
    expect(await run).toBe(2)
    expect([t.value, d.value]).toEqual(['The title', 'We will receive it'])
  })
})
