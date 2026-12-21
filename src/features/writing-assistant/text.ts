/**
 * Text helpers for the writing assistant. All offsets in the app are JavaScript string
 * offsets (UTF-16 units); the server speaks Unicode code points. Nothing here touches the DOM.
 */

/** Code point offset → UTF-16 offset in `s` (null when past the end). */
export function cpToUtf16(s: string, cp: number): number | null {
  if (!Number.isInteger(cp) || cp < 0) return null
  let i = 0
  let n = 0
  while (n < cp) {
    if (i >= s.length) return null
    const c = s.charCodeAt(i)
    i += c >= 0xd800 && c <= 0xdbff && i + 1 < s.length ? 2 : 1
    n++
  }
  return i
}
/** UTF-16 offset → code point offset. */
export function utf16ToCp(s: string, u: number): number {
  let n = 0
  for (let i = 0; i < u && i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff) i++
    n++
  }
  return n
}

/** Small, fast, stable string hash (FNV-1a, 32 bit) as base-36. */
export function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

export interface TextSegment {
  /** offset of the segment in the whole text */
  start: number
  text: string
  /** hash of the text: the segment's revision */
  rev: string
}
/** Paragraphs (split on line breaks); empty lines are skipped. */
export function segments(text: string): TextSegment[] {
  const out: TextSegment[] = []
  let at = 0
  for (const line of text.split('\n')) {
    if (line.trim()) out.push({ start: at, text: line, rev: hash(line) })
    at += line.length + 1
  }
  return out
}

export interface Span {
  start: number
  end: number
}
/**
 * Parts of a text the assistant must never change: URLs, emails, inline code, fenced code blocks
 * (Markdown), link targets, HTML tags, numbers with units or currency, dates and times.
 */
export function protectedSpans(text: string, markdown = false): Span[] {
  const out: Span[] = []
  const add = (re: RegExp) => {
    for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length })
  }
  add(/\bhttps?:\/\/[^\s<>()]+|\bwww\.[^\s<>()]+/gi)
  add(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)
  add(/`[^`\n]+`/g)
  add(/<\/?[a-z][^>]*>/gi)
  // numbers, money, dates, times, versions: 12, 1,000.50, ₹500, $9.99, 2026-12-21, 10:30, v1.2.3
  add(/[$₹€£¥]?\d[\d,.:/-]*\d?%?/g)
  if (markdown) {
    add(/^(```|~~~)[\s\S]*?^\1/gm)
    add(/\]\([^)\n]*\)/g)
    add(/^\s{0,3}(#{1,6}|[-*+]|\d+\.|>|- \[[ xX]\])\s/gm) // block markers stay as they are
    add(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g)
  }
  return out.sort((a, b) => a.start - b.start)
}
export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end
