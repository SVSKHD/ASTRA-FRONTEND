/**
 * Model output is untrusted. This turns the server's raw suggestions for one segment into
 * suggestions that are safe to show: the offsets point at exactly `original`, nothing overlaps,
 * nothing touches protected text (code, URLs, numbers…), the category is known and the
 * replacement is a real, bounded change. Everything else is dropped.
 */
import { cpToUtf16, overlaps, type Span } from './text'
import { CATEGORIES, type Category, type RawSuggestion, type SegSuggestion } from './types'

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/

export interface ValidateOpts {
  mode: 'check' | 'rewrite'
  /** spans of the segment that must not change (relative to the segment) */
  protect?: Span[]
  /** single-line fields refuse replacements with line breaks */
  singleLine?: boolean
}

export function validate(text: string, raw: RawSuggestion[], o: ValidateOpts): SegSuggestion[] {
  const ok: SegSuggestion[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const original = r.original
    const replacement = r.replacement
    if (typeof original !== 'string' || typeof replacement !== 'string') continue
    if (!original || original === replacement) continue
    if (CONTROL.test(replacement)) continue
    if (o.singleLine && /[\r\n]/.test(replacement)) continue
    if (replacement.length > (o.mode === 'rewrite' ? Math.max(400, original.length * 3) : original.length * 3 + 40)) continue
    const category = (CATEGORIES as readonly string[]).includes(String(r.category)) ? (r.category as Category) : null
    if (!category) continue
    const explanation = typeof r.explanation === 'string' ? r.explanation.replace(/\s+/g, ' ').trim().slice(0, 160) : ''

    // offsets come as code points; they must point at `original`. If they don't, accept only a
    // single unambiguous occurrence of `original` in the segment.
    let start = typeof r.start === 'number' ? cpToUtf16(text, r.start) : null
    let end = typeof r.end === 'number' ? cpToUtf16(text, r.end) : null
    if (start == null || end == null || text.slice(start, end) !== original) {
      const first = text.indexOf(original)
      if (first < 0 || text.indexOf(original, first + 1) >= 0) continue
      start = first
      end = first + original.length
    }
    const span = { start, end }
    if (o.protect?.some((p) => overlaps(p, span))) continue
    if (ok.some((x) => overlaps(x, span))) continue
    ok.push({ start, end, original, replacement, category, explanation })
  }
  return ok.sort((a, b) => a.start - b.start)
}

/** The server's response shape, checked. Throws on anything else. */
export function parseResponse(body: unknown): { provider: string; model: string; suggestions: RawSuggestion[] } {
  const b = body as { provider?: unknown; model?: unknown; suggestions?: unknown }
  if (!b || typeof b !== 'object' || !Array.isArray(b.suggestions)) throw new Error('malformed response')
  return {
    provider: typeof b.provider === 'string' ? b.provider.slice(0, 40) : '',
    model: typeof b.model === 'string' ? b.model.slice(0, 80) : '',
    suggestions: (b.suggestions as RawSuggestion[]).slice(0, 200),
  }
}
