/**
 * The writing assistant engine: one store for every registered editor.
 *
 * Rules it keeps (see CLAUDE.md "Writing assistant"):
 * - Nothing in an editor changes unless the person presses Accept on that one suggestion.
 *   Responses, opening the popover, dismissing and closing never touch the text.
 * - A suggestion is tied to the exact paragraph text it was found in (its revision). When that
 *   text changes, the suggestion disappears; Accept re-checks the exact range first.
 * - Requests: only after a typing pause, never during IME composition, only changed paragraphs
 *   near the caret, deduplicated, cached (bounded), cancelled when outdated, latest wins, rate
 *   limited with backoff. Hidden or prewarmed editors are never analysed (only after real input
 *   or focus in them). Signing out cancels everything and clears every cache.
 * - Only the paragraph text is sent. Nothing is logged.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowReactive, watch } from 'vue'
import { useSettings } from '@/stores/settings'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { writingService, toWritingError } from '@/services/writingAssistant'
import { fieldAdapter } from './adapters/field'
import { richAdapter } from './adapters/rich'
import type { EditorAdapter } from './adapters/types'
import { hash, protectedSpans, segments, type TextSegment } from './text'
import { validate } from './validate'
import { WritingError, type CheckKind, type RewriteAction, type SegSuggestion, type Suggestion, type WritingConfig, type WritingStyle } from './types'

export interface EditorOptions {
  /** unique id for this field, e.g. `task:t1:title` */
  id: string
  format?: 'plain' | 'markdown'
  /** hide suggestions another assistant already offers (Bubbles on tasks) */
  suppress?: (s: Suggestion) => boolean
}

const MIN_CHARS = 12
const CACHE_MAX = 300
const AUTO_PER_MINUTE = 8
const NEAR = 2 // paragraphs around the caret

interface EditorState {
  opts: EditorOptions
  ad: EditorAdapter
  timer?: ReturnType<typeof setTimeout>
  ctrl?: AbortController
  seq: number
  composing: boolean
  lastInput: number
  checking: boolean
  error: string
  list: Suggestion[]
  dispose: () => void
}
interface UndoRec {
  editor: string
  start: number
  before: string
  after: string
}

export const useWriting = defineStore('writing', () => {
  const settings = useSettings()
  const ui = useUi()

  const cfg = reactive<WritingConfig>({ state: 'unknown', provider: '', model: '', maxChars: 4000, maxSegments: 6, reason: '' })
  const editors = shallowReactive(new Map<string, EditorState>())
  /** per-editor suggestion counts (for the assistant button) */
  const counts = reactive<Record<string, number>>({})
  const busy = reactive<Record<string, boolean>>({})
  const focused = ref<string | null>(null)
  const cache = new Map<string, SegSuggestion[]>()
  const inflight = new Map<string, Promise<SegSuggestion[] | null>>()
  const dismissed = new Set<string>()
  const history: UndoRec[] = []
  let autoTimes: number[] = []
  let backoffUntil = 0
  let backoffMs = 0

  /** the open suggestion popover */
  const pop = reactive<{ open: boolean; editor: string; id: string; rect: DOMRect | null; focus: boolean }>({ open: false, editor: '', id: '', rect: null, focus: false })

  const on = computed(() => settings.s.writingOn === true)
  const auto = computed(() => on.value && settings.s.writingMode === 'auto' && (settings.s.writingSpell || settings.s.writingGrammar))
  const usable = computed(() => on.value && cfg.state === 'ready')
  const kinds = (): CheckKind[] => {
    const k: CheckKind[] = []
    if (settings.s.writingSpell !== false) k.push('spelling')
    if (settings.s.writingGrammar !== false) k.push('grammar', 'punctuation', 'capitalization')
    if (settings.s.writingSentences) k.push('clarity')
    return k.length ? k : ['spelling']
  }
  const style = (): WritingStyle => (['neutral', 'professional', 'friendly', 'concise'].includes(settings.s.writingStyle) ? settings.s.writingStyle : 'neutral') as WritingStyle

  /* ---------- server capability ---------- */
  let cfgCtrl: AbortController | null = null
  async function loadConfig(force = false) {
    if (!force && (cfg.state === 'ready' || cfg.state === 'checking' || cfg.state === 'unsupported')) return
    cfgCtrl?.abort()
    cfgCtrl = new AbortController()
    cfg.state = 'checking'
    try {
      Object.assign(cfg, await writingService.config(cfgCtrl.signal))
    } catch (e) {
      const w = toWritingError(e)
      if (w.kind === 'aborted') return
      cfg.state = w.kind === 'unsupported' ? 'unsupported' : w.kind === 'off' ? 'off' : 'error'
      cfg.reason = w.message
      cfg.provider = ''
      cfg.model = ''
    }
  }

  /* ---------- registration ---------- */
  function register(el: HTMLElement, opts: EditorOptions) {
    unregister(opts.id)
    const ad = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? fieldAdapter(el) : richAdapter(el, opts.id)
    const st: EditorState = { opts, ad, seq: 0, composing: false, lastInput: 0, checking: false, error: '', list: [], dispose: () => {} }
    const onInput = (e: Event) => {
      st.lastInput = Date.now()
      // "/autocorrect" then a space (phones send no usable keydown for it)
      const ie = e as InputEvent
      if (ie.inputType === 'insertText' && ie.data === ' ' && !st.composing && !applying && runCommand(st, 1)) return
      render(st) // stale underlines go at once
      if (pop.open && pop.editor === opts.id) closePopover()
      schedule(st)
    }
    const onFocus = () => {
      focused.value = opts.id
      if (auto.value && usable.value) schedule(st, 600)
    }
    const onBlur = () => setTimeout(() => focused.value === opts.id && !pop.open && (focused.value = null), 180)
    const onCs = () => (st.composing = true)
    const onCe = () => {
      st.composing = false
      onInput(new Event('input'))
    }
    const onClick = () => openAtCaret(st, false)
    const onKey = (e: KeyboardEvent) => {
      // "/autocorrect" then Enter or Tab: run it instead of starting a new line
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.isComposing && !st.composing && runCommand(st, 0)) {
        // the field's own Enter (create the task, add a list item…) must not run as well
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      // Ctrl/⌘ + . opens the suggestion at the caret (keyboard users)
      if ((e.ctrlKey || e.metaKey) && e.key === '.') {
        e.preventDefault()
        openAtCaret(st, true)
      }
    }
    el.addEventListener('input', onInput)
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
    el.addEventListener('compositionstart', onCs)
    el.addEventListener('compositionend', onCe)
    el.addEventListener('click', onClick)
    el.addEventListener('keydown', onKey, true) // capture: before the field's own key handlers
    st.dispose = () => {
      el.removeEventListener('input', onInput)
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
      el.removeEventListener('compositionstart', onCs)
      el.removeEventListener('compositionend', onCe)
      el.removeEventListener('click', onClick)
      el.removeEventListener('keydown', onKey, true)
    }
    editors.set(opts.id, st)
    render(st) // cached suggestions for this text show without a request
    return () => unregister(opts.id)
  }
  function unregister(id: string) {
    const st = editors.get(id)
    if (!st) return
    clearTimeout(st.timer)
    st.ctrl?.abort()
    st.dispose()
    st.ad.destroy()
    editors.delete(id)
    delete counts[id]
    delete busy[id]
    if (pop.editor === id) closePopover()
    if (focused.value === id) focused.value = null
  }

  /* ---------- analysis ---------- */
  const keyOf = (mode: string, seg: string) => `${mode}|${kinds().join(',')}|${style()}|${hash(seg)}`
  function remember(k: string, v: SegSuggestion[]) {
    cache.delete(k)
    cache.set(k, v)
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
  }
  function visible(el: HTMLElement) {
    return el.isConnected && el.getClientRects().length > 0 && globalThis.document?.visibilityState !== 'hidden' && !el.closest('[inert],[aria-hidden="true"]')
  }
  function schedule(st: EditorState, delay = Number(settings.s.writingDelay) || 1500) {
    clearTimeout(st.timer)
    if (!auto.value || !usable.value) return
    st.timer = setTimeout(() => void analyze(st, false), delay)
  }

  /** paragraphs to check: changed ones near the caret first */
  function pick(st: EditorState, all: TextSegment[], manual: boolean): TextSegment[] {
    const caret = st.ad.caret() ?? st.ad.selection()?.start ?? 0
    let at = all.findIndex((s) => caret >= s.start && caret <= s.start + s.text.length)
    if (at < 0) at = all.length - 1
    const near = manual ? all : all.slice(Math.max(0, at - NEAR), at + NEAR + 1)
    return near
      .filter((s) => s.text.trim().length >= (manual ? 2 : 8) && !cache.has(keyOf('check', s.text)))
      .sort((a, b) => Math.abs(all.indexOf(a) - at) - Math.abs(all.indexOf(b) - at))
      .slice(0, cfg.maxSegments)
  }

  async function analyze(st: EditorState, manual: boolean) {
    if (!usable.value || !editors.has(st.opts.id)) return
    if (st.composing) return schedule(st) // never while an IME is composing
    if (!manual) {
      if (!visible(st.ad.el)) return
      if (Date.now() - st.lastInput < 700) return schedule(st) // still typing
      if (Date.now() < backoffUntil || globalThis.navigator?.onLine === false) return
      autoTimes = autoTimes.filter((t) => Date.now() - t < 60_000)
      if (autoTimes.length >= AUTO_PER_MINUTE) return schedule(st, 60_000 - (Date.now() - autoTimes[0]))
    }
    const text = st.ad.text()
    if (!manual && text.trim().length < MIN_CHARS) return render(st)
    const todo = pick(st, segments(text), manual)
    if (!todo.length) return render(st)
    let budget = cfg.maxChars * cfg.maxSegments
    const batch = todo.filter((s) => (budget -= s.text.length) >= 0 && s.text.length <= cfg.maxChars)
    if (!batch.length) return render(st)

    // latest wins: a newer request for this editor cancels the older one
    st.ctrl?.abort()
    const ctrl = new AbortController()
    st.ctrl = ctrl
    const seq = ++st.seq
    if (!manual) autoTimes.push(Date.now())
    st.checking = busy[st.opts.id] = true
    st.error = ''
    try {
      await Promise.all(
        batch.map((seg) => {
          const k = keyOf('check', seg.text)
          let p = inflight.get(k) // identical paragraph already on its way: share it
          if (!p) {
            p = request(seg.text, st, ctrl.signal).finally(() => inflight.delete(k))
            inflight.set(k, p)
          }
          return p.then((v) => v && remember(k, v))
        }),
      )
      backoffMs = 0
    } catch (e) {
      const w = toWritingError(e)
      if (w.kind === 'aborted') return
      st.error = w.message
      if (w.kind === 'rate' || w.kind === 'server' || w.kind === 'timeout') {
        backoffMs = Math.min(120_000, Math.max(w.retryAfterMs ?? 0, backoffMs ? backoffMs * 2 : 5000))
        backoffUntil = Date.now() + backoffMs
      }
      if (w.kind === 'unsupported' || w.kind === 'off') (cfg.state = w.kind), (cfg.reason = w.message)
      if (w.kind === 'session' || w.kind === 'budget') cfg.state = 'off'
      if (manual) ui.toast(w.message, 'spellcheck')
    } finally {
      if (seq === st.seq) st.checking = busy[st.opts.id] = false
    }
    if (seq === st.seq) render(st)
    if (manual) {
      const n = st.list.length
      ui.toast(n ? `${n} suggestion${n === 1 ? '' : 's'} · tap an underline to review` : 'No suggestions', 'spellcheck')
    }
  }

  async function request(seg: string, st: EditorState, signal: AbortSignal): Promise<SegSuggestion[] | null> {
    const md = st.opts.format === 'markdown'
    const res = await writingService.suggest(
      { mode: 'check', kinds: kinds(), action: null, style: style(), format: md ? 'markdown' : 'plain', segments: [{ id: 's0', text: seg }] },
      signal,
    )
    if (res.model) cfg.model = res.model
    if (res.provider) cfg.provider = res.provider
    const mine = res.suggestions.filter((r) => r && r.segment === 's0')
    return validate(seg, mine, { mode: 'check', protect: protectedSpans(seg, md), singleLine: st.ad.el instanceof HTMLInputElement })
  }

  /* ---------- placing suggestions in the current text ---------- */
  const dismissKey = (rev: string, s: SegSuggestion) => `${rev}|${s.start}|${s.original}|${s.replacement}`
  function place(st: EditorState): Suggestion[] {
    const out: Suggestion[] = []
    for (const seg of segments(st.ad.text())) {
      const found = cache.get(keyOf('check', seg.text))
      if (!found) continue
      for (const s of found) {
        if (dismissed.has(dismissKey(seg.rev, s))) continue
        const sug: Suggestion = { ...s, id: `${st.opts.id}:${seg.rev}:${s.start}:${hash(s.original + '→' + s.replacement)}`, editor: st.opts.id, rev: seg.rev, absStart: seg.start + s.start, absEnd: seg.start + s.end }
        if (st.opts.suppress?.(sug)) continue
        out.push(sug)
      }
    }
    return out
  }
  function render(st: EditorState) {
    st.list = on.value ? place(st) : []
    counts[st.opts.id] = st.list.length
    st.ad.decorate(st.list)
    if (pop.open && pop.editor === st.opts.id && !st.list.some((s) => s.id === pop.id) && !rewrite.value) closePopover()
  }
  function renderAll() {
    for (const st of editors.values()) render(st)
  }

  /* ---------- popover ---------- */
  const rewrite = ref<Suggestion | null>(null)
  const current = computed<Suggestion | null>(() => {
    if (!pop.open) return null
    if (rewrite.value && rewrite.value.id === pop.id) return rewrite.value
    return editors.get(pop.editor)?.list.find((s) => s.id === pop.id) ?? null
  })
  function openAtCaret(st: EditorState, focus: boolean) {
    const c = st.ad.caret()
    if (c == null) return
    const s = st.list.find((x) => c >= x.absStart && c <= x.absEnd)
    if (s) openSuggestion(s, focus)
    else if (pop.open && pop.editor === st.opts.id) closePopover()
  }
  function openSuggestion(s: Suggestion, focus = false) {
    const st = editors.get(s.editor)
    if (!st) return
    pop.open = true
    pop.editor = s.editor
    pop.id = s.id
    pop.focus = focus
    pop.rect = st.ad.rect(s.absStart, s.absEnd)
  }
  function reposition() {
    const s = current.value
    const st = s && editors.get(s.editor)
    if (s && st) {
      st.ad.sync()
      pop.rect = st.ad.rect(s.absStart, s.absEnd)
    }
  }
  function closePopover() {
    pop.open = false
    pop.id = ''
    rewrite.value = null
  }

  /* ---------- approval ---------- */
  /** Apply exactly this one suggestion. False (and nothing changed) when it is out of date. */
  function accept(id: string): boolean {
    const s = current.value?.id === id ? current.value : null
    const st = s && editors.get(s.editor)
    if (!s || !st) return false
    if (st.composing) return false
    const text = st.ad.text()
    // still exactly what was checked? the words, and (for a check) the whole paragraph around them
    const seg = segments(text).find((x) => s.absStart >= x.start && s.absEnd <= x.start + x.text.length)
    const isRewrite = rewrite.value?.id === s.id
    const fresh = text.slice(s.absStart, s.absEnd) === s.original && (isRewrite ? hash(s.original) === s.rev : !!seg && seg.rev === s.rev)
    if (!fresh) {
      closePopover()
      render(st)
      ui.toast('That text changed · suggestion removed', 'history')
      return false
    }
    const ok = st.ad.replace(s.absStart, s.absEnd, s.replacement)
    // the paragraph's other suggestions stay, moved to where they now are
    if (ok && seg && !isRewrite) carryOver(seg.text, s.start, s.end, s.replacement)
    closePopover()
    if (!ok) {
      render(st)
      ui.toast('Couldn’t apply that change · your text is unchanged', 'error')
      return false
    }
    const rec: UndoRec = { editor: s.editor, start: s.absStart, before: s.original, after: s.replacement }
    history.push(rec)
    if (history.length > 50) history.shift()
    render(st)
    ui.toast(`Changed “${clip(s.original)}” to “${clip(s.replacement)}”`, 'spellcheck', () => undo(rec))
    return true
  }
  /** After accepting one fix in a paragraph, keep that paragraph's other suggestions. */
  function carryOver(segText: string, start: number, end: number, rep: string) {
    const was = cache.get(keyOf('check', segText))
    if (!was) return
    const now = segText.slice(0, start) + rep + segText.slice(end)
    const d = rep.length - (end - start)
    const oldRev = hash(segText)
    const newRev = hash(now)
    const moved: SegSuggestion[] = []
    for (const x of was) {
      if (!(x.end <= start || x.start >= end)) continue
      const y = x.start >= end ? { ...x, start: x.start + d, end: x.end + d } : x
      if (now.slice(y.start, y.end) !== y.original) continue
      moved.push(y)
      // a suggestion dismissed before stays dismissed: accepting another one is not "new text"
      if (dismissed.has(dismissKey(oldRev, x))) dismissed.add(dismissKey(newRev, y))
    }
    remember(keyOf('check', now), moved)
  }

  /** Undo one accepted change, leaving every other edit alone. */
  function undo(rec: UndoRec): boolean {
    const st = editors.get(rec.editor)
    if (!st) return false
    const text = st.ad.text()
    let at = text.slice(rec.start, rec.start + rec.after.length) === rec.after ? rec.start : -1
    if (at < 0) {
      // the text around it moved: undo only if the change is still there exactly once
      const i = text.indexOf(rec.after)
      at = i >= 0 && text.indexOf(rec.after, i + 1) < 0 ? i : -1
    }
    if (at < 0) {
      ui.toast('Can’t undo · that text has changed since', 'history')
      return false
    }
    const ok = st.ad.replace(at, at + rec.after.length, rec.before)
    const i = history.indexOf(rec)
    if (i >= 0) history.splice(i, 1)
    render(st)
    return ok
  }
  function dismiss(id: string) {
    const s = current.value?.id === id ? current.value : null
    // dismissed for this exact paragraph text: it stays hidden until that paragraph changes
    if (s && !rewrite.value) dismissed.add(dismissKey(s.rev, s))
    closePopover()
    const st = s && editors.get(s.editor)
    if (st) render(st)
  }

  /* ---------- manual actions ---------- */
  function checkNow(id: string) {
    const st = editors.get(id)
    if (!st) return
    if (!usable.value) return void ui.toast(cfg.reason || 'The writing assistant is not available', 'spellcheck')
    // a manual check also refreshes paragraphs already in the cache
    for (const seg of segments(st.ad.text())) cache.delete(keyOf('check', seg.text))
    void analyze(st, true)
  }
  /** One manual rewrite of the selection (or the paragraph at the caret), shown for approval. */
  async function rewriteAt(id: string, action: RewriteAction, at?: { start: number; end: number } | null) {
    const st = editors.get(id)
    if (!st) return
    if (!usable.value) return void ui.toast(cfg.reason || 'The writing assistant is not available', 'spellcheck')
    const text = st.ad.text()
    let r = at && at.end > at.start ? at : st.ad.selection()
    if (!r) {
      const c = st.ad.caret() ?? 0
      const seg = segments(text).find((s) => c >= s.start && c <= s.start + s.text.length) ?? segments(text)[0]
      if (!seg) return void ui.toast('Write something first', 'spellcheck')
      r = { start: seg.start, end: seg.start + seg.text.length }
    }
    const part = text.slice(r.start, r.end)
    if (part.trim().length < 2 || part.length > cfg.maxChars) return void ui.toast(part.length > cfg.maxChars ? 'Select a shorter part' : 'Select some text first', 'spellcheck')
    st.ctrl?.abort()
    const ctrl = new AbortController()
    st.ctrl = ctrl
    st.checking = busy[id] = true
    try {
      const md = st.opts.format === 'markdown'
      const res = await writingService.suggest({ mode: 'rewrite', kinds: [], action, style: style(), format: md ? 'markdown' : 'plain', segments: [{ id: 's0', text: part }] }, ctrl.signal)
      const [v] = validate(part, res.suggestions.filter((x) => x?.segment === 's0'), { mode: 'rewrite', singleLine: st.ad.el instanceof HTMLInputElement })
      // a rewrite must keep code, links, numbers and dates exactly
      const kept = protectedSpans(part, md).every((p) => (v?.replacement ?? '').includes(part.slice(p.start, p.end)))
      if (!v || v.start !== 0 || v.end !== part.length || !kept) return void ui.toast('No better wording found', 'spellcheck')
      if (st.ad.text().slice(r.start, r.end) !== part) return void ui.toast('That text changed · try again', 'history')
      rewrite.value = { ...v, id: `${id}:rw:${hash(part)}:${action}`, editor: id, rev: hash(part), absStart: r.start, absEnd: r.end }
      pop.open = true
      pop.editor = id
      pop.id = rewrite.value.id
      pop.focus = true
      pop.rect = st.ad.rect(r.start, r.end)
    } catch (e) {
      const w = toWritingError(e)
      if (w.kind !== 'aborted') ui.toast(w.message, 'spellcheck')
    } finally {
      st.checking = busy[id] = false
    }
  }

  /* ---------- /autocorrect: the one bulk approval ---------- */
  /**
   * The person typed the command (`/autocorrect`, or a near miss like `/autocorrcet`) at the caret,
   * followed by Enter, Tab (`after` 0) or a space (`after` 1, already inserted). Removes the
   * command and corrects the record it was typed in.
   */
  function runCommand(st: EditorState, after: number): boolean {
    const c = st.ad.caret()
    if (c == null) return false
    const text = st.ad.text()
    const m = /(^|[ \t\n])\/([A-Za-z]{5,14})$/.exec(text.slice(0, c - after))
    if (!m || !isAutocorrect(m[2])) return false
    // remove the command and the space typed before it (not a line break)
    const start = c - after - m[2].length - 1 - (m[1] === ' ' || m[1] === '\t' ? 1 : 0)
    const cmd = '/' + m[2]
    const was = text.split(cmd).length
    applying = true
    try {
      st.ad.replace(start, c, '')
    } finally {
      applying = false
    }
    // editors that re-render (Markdown) may tidy spaces, so judge by the command being gone
    if (st.ad.text().split(cmd).length >= was) return false
    void autocorrect(st.opts.id)
    return true
  }

  /** the record an editor belongs to: `note:n1:body` → `note:n1:` (title, body, checklist…), `newtask:title` → `newtask:` */
  const recordOf = (id: string) => {
    const p = id.split(':')
    return p.slice(0, p.length >= 3 ? 2 : 1).join(':') + ':'
  }
  const FIX_KINDS: CheckKind[] = ['spelling', 'grammar', 'punctuation', 'capitalization']
  const FIXABLE = new Set<string>(FIX_KINDS)
  const fixing = new Set<string>()
  /** true while the engine itself is changing text (never read its own edits as typing a command) */
  let applying = false

  /**
   * Correct every spelling, grammar, punctuation and capitalization mistake in the record this
   * editor belongs to (all its fields), because the person asked for exactly that. Each change is
   * still re-checked against the text it was found in; one Undo reverts all of them.
   */
  async function autocorrect(id: string): Promise<number> {
    const origin = editors.get(id)
    if (!origin) return 0
    if (!on.value) {
      ui.toast('Turn on the writing assistant in Settings to use /autocorrect', 'spellcheck')
      return 0
    }
    if (cfg.state !== 'ready') await loadConfig(cfg.state === 'error')
    if (!usable.value) {
      ui.toast(cfg.reason || 'The writing assistant is not available', 'spellcheck')
      return 0
    }
    const rec = recordOf(id)
    if (fixing.has(rec)) return 0
    fixing.add(rec)
    const group = [...editors.values()].filter((x) => x.opts.id.startsWith(rec))
    const caret = origin.ad.caret() ?? origin.ad.text().length
    for (const x of group) busy[x.opts.id] = true
    let done: UndoRec[] = []
    try {
      // 1. find: every paragraph of every field, a few at a time (the same paragraph once)
      const found = new Map<string, SegSuggestion[]>()
      const todo = [...new Set(group.flatMap((x) => segments(x.ad.text()).map((g) => g.text)).filter((t) => t.trim().length >= 2 && t.length <= cfg.maxChars))]
      const md = (t: string) => group.some((x) => x.opts.format === 'markdown' && x.ad.text().includes(t))
      const single = (t: string) => group.some((x) => x.ad.el instanceof HTMLInputElement && x.ad.text() === t)
      const ctrl = new AbortController()
      let i = 0
      const worker = async () => {
        while (i < todo.length) {
          const t = todo[i++]
          const k = 'fix|' + hash(t)
          const hit = cache.get(k)
          if (hit) {
            found.set(t, hit)
            continue
          }
          const res = await writingService.suggest({ mode: 'check', kinds: FIX_KINDS, action: null, style: style(), format: md(t) ? 'markdown' : 'plain', segments: [{ id: 's0', text: t }] }, ctrl.signal)
          const v = validate(t, res.suggestions.filter((r) => r?.segment === 's0'), { mode: 'check', protect: protectedSpans(t, md(t)), singleLine: single(t) }).filter((x) => FIXABLE.has(x.category))
          remember(k, v)
          found.set(t, v)
        }
      }
      try {
        await Promise.all(Array.from({ length: Math.min(3, todo.length) }, worker))
      } catch (e) {
        ctrl.abort()
        const w = toWritingError(e)
        if (w.kind !== 'aborted') ui.toast(w.message, 'spellcheck')
        return 0
      }
      // 2. apply: per field, last to first so earlier offsets stay true; only where the paragraph
      //    is still exactly the text that was checked and the words are still there
      let place = caret
      applying = true
      for (const x of group) {
        if (!editors.has(x.opts.id) || x.composing) continue
        const text = x.ad.text()
        const list: Suggestion[] = []
        for (const g of segments(text))
          for (const f of found.get(g.text) ?? []) list.push({ ...f, id: '', editor: x.opts.id, rev: g.rev, absStart: g.start + f.start, absEnd: g.start + f.end })
        list.sort((a, b) => b.absStart - a.absStart)
        let floor = Infinity
        for (const f of list) {
          if (f.absEnd > floor) continue // overlaps one already applied
          const now = x.ad.text()
          if (now.slice(f.absStart, f.absEnd) !== f.original) continue
          if (!x.ad.replace(f.absStart, f.absEnd, f.replacement)) continue
          floor = f.absStart
          done.push({ editor: x.opts.id, start: f.absStart, before: f.original, after: f.replacement })
          if (x === origin && f.absEnd <= place) place += f.replacement.length - f.original.length
        }
        render(x)
      }
      applying = false
      if (editors.has(id)) origin.ad.place(Math.max(0, place))
      const recs = done
      const n = recs.length
      ui.toast(n ? `Corrected ${n} mistake${n === 1 ? '' : 's'}` : 'No mistakes found', 'spellcheck', n ? () => undoAll(recs) : undefined)
      return n
    } finally {
      applying = false
      fixing.delete(rec)
      for (const x of group) busy[x.opts.id] = false
      done = []
    }
  }
  /** Undo a whole /autocorrect, newest change first (so every recorded offset is still true). */
  function undoAll(recs: UndoRec[]) {
    let failed = 0
    for (const r of [...recs].reverse()) if (!undo(r)) failed++
    if (failed) ui.toast(`${failed} change${failed === 1 ? '' : 's'} couldn’t be undone · that text has changed since`, 'history')
  }

  /* ---------- sign out / account switch ---------- */
  function clearAll(full = true) {
    cfgCtrl?.abort()
    for (const st of editors.values()) {
      clearTimeout(st.timer)
      st.ctrl?.abort()
      st.list = []
      st.ad.decorate([])
      counts[st.opts.id] = 0
      busy[st.opts.id] = false
    }
    inflight.clear()
    closePopover()
    if (full) {
      cache.clear()
      dismissed.clear()
      history.length = 0
      autoTimes = []
      backoffUntil = backoffMs = 0
      cfg.state = 'unknown'
      if (on.value) void loadConfig()
    }
  }
  // watchers start last, once everything above exists (an immediate run touches all of it)
  const auth = useAuth()
  watch(on, (v) => (v ? void loadConfig() : clearAll(false)), { immediate: true })
  watch(
    () => auth.user?.email,
    () => clearAll(true),
  )
  watch([() => settings.s.writingSpell, () => settings.s.writingGrammar, () => settings.s.writingSentences, () => settings.s.writingStyle], renderAll)

  return {
    cfg, counts, busy, focused, pop, current, on, auto, usable,
    selectionOf: (id: string) => editors.get(id)?.ad.selection() ?? null,
    firstSuggestion: (id: string) => editors.get(id)?.list[0] ?? null,
    rectOf: (id: string) => editors.get(id)?.ad.el.getBoundingClientRect() ?? null,
    loadConfig, register, unregister, openSuggestion, closePopover, reposition, accept, dismiss, undo, checkNow, rewriteAt, autocorrect, clearAll,
    /** for tests */
    _cache: cache, _editors: editors,
  }
})

/** `/autocorrect`, `/autocorrcet`, `/AutoCorrect`…: within two typos; also `/correct` */
export function isAutocorrect(word: string): boolean {
  const w = word.toLowerCase()
  if (w === 'correct') return true
  const t = 'autocorrect'
  if (Math.abs(w.length - t.length) > 2) return false
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j)
  for (let i = 1; i <= w.length; i++) {
    const cur = [i]
    for (let j = 1; j <= t.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (w[i - 1] === t[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[t.length] <= 2
}

const clip = (s: string) => (s.length > 28 ? s.slice(0, 27) + '…' : s)
export { WritingError }
