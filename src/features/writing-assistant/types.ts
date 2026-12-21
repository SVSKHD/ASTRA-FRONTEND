/** Writing assistant: shared types (see docs/writing-assistant-api.md). */

export type CheckKind = 'spelling' | 'grammar' | 'punctuation' | 'capitalization' | 'clarity'
export type RewriteAction = 'clarity' | 'professional' | 'concise' | 'expand' | 'tone'
export type WritingStyle = 'neutral' | 'professional' | 'friendly' | 'concise'
export type Category = CheckKind | 'style' | 'rewrite'
export const CATEGORIES: readonly Category[] = ['spelling', 'grammar', 'punctuation', 'capitalization', 'clarity', 'style', 'rewrite']

/** A segment sent for analysis: one paragraph (or the selection, for a rewrite). */
export interface Segment {
  id: string
  text: string
}
export interface SuggestRequest {
  mode: 'check' | 'rewrite'
  kinds: CheckKind[]
  action: RewriteAction | null
  style: WritingStyle
  format: 'plain' | 'markdown'
  segments: Segment[]
}
/** One suggestion as the server sends it (untrusted). Offsets are Unicode code points. */
export interface RawSuggestion {
  segment: unknown
  start: unknown
  end: unknown
  original: unknown
  replacement: unknown
  category: unknown
  explanation: unknown
}
export interface SuggestResponse {
  provider: string
  model: string
  suggestions: RawSuggestion[]
}

/**
 * A validated suggestion, relative to the segment it was found in. `seg` is the hash of the
 * segment text it was computed for (its source revision): if that text is gone, so is the suggestion.
 */
export interface SegSuggestion {
  /** offsets in JavaScript string units (UTF-16), inside the segment */
  start: number
  end: number
  original: string
  replacement: string
  category: Category
  explanation: string
}

/** A suggestion placed in an editor's current text. */
export interface Suggestion extends SegSuggestion {
  /** unique per editor, stable while the text it refers to is unchanged */
  id: string
  /** the registered editor (field) it belongs to */
  editor: string
  /** hash of the segment text it was computed for */
  rev: string
  /** absolute offsets in the editor's current text */
  absStart: number
  absEnd: number
}

export interface WritingConfig {
  state: 'unknown' | 'checking' | 'ready' | 'off' | 'unsupported' | 'error'
  provider: string
  model: string
  maxChars: number
  maxSegments: number
  reason: string
}

export type WritingErrorKind = 'offline' | 'session' | 'rate' | 'budget' | 'off' | 'unsupported' | 'timeout' | 'invalid' | 'aborted' | 'server'
export class WritingError extends Error {
  constructor(
    public kind: WritingErrorKind,
    message: string,
    public retryAfterMs?: number,
  ) {
    super(message)
  }
}
