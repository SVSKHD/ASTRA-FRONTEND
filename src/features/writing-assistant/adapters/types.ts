import type { Suggestion } from '../types'

/** What the engine needs from an editor. Adapters never decide anything; they read, draw and apply. */
export interface EditorAdapter {
  readonly el: HTMLElement
  readonly kind: 'field' | 'rich'
  /** the editor's current text (rich editors: block text joined with line breaks, code skipped) */
  text(): string
  /** caret offset when the selection is collapsed, else null */
  caret(): number | null
  /** the selected range, when there is one */
  selection(): { start: number; end: number } | null
  /** screen rectangle of a range, for the popover */
  rect(start: number, end: number): DOMRect | null
  /**
   * Replace exactly [start, end) with `text`, through the editor's own input path (so the
   * existing save, sync and undo/redo behave as if the person typed it). False when it can't.
   */
  replace(start: number, end: number, text: string): boolean
  /** focus the editor with a collapsed caret at this offset */
  place(at: number): void
  /** draw (or clear) the underlines; purely visual, never saved */
  decorate(list: Suggestion[]): void
  /** keep decorations aligned after layout or scroll changes */
  sync(): void
  destroy(): void
}
