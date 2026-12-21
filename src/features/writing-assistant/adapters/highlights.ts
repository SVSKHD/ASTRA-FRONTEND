/**
 * One shared CSS Custom Highlight registry for every rich editor: highlights are global by name,
 * so each editor's ranges are kept here and the named highlights rebuilt from all of them.
 * Painted by `::highlight(wa-…)` rules in main.css. No elements are ever added to the document.
 */
type HL = { add(r: Range): void }
type Registry = { set(name: string, h: unknown): void; delete(name: string): void }

const byEditor = new Map<string, { category: string; range: Range }[]>()
const NAMES = ['spelling', 'grammar', 'punctuation', 'capitalization', 'clarity', 'style', 'rewrite']

export const highlightsSupported = () =>
  typeof (globalThis as { Highlight?: unknown }).Highlight === 'function' && !!(globalThis.CSS as unknown as { highlights?: Registry })?.highlights

export function setHighlights(editor: string, ranges: { category: string; range: Range }[]) {
  if (ranges.length) byEditor.set(editor, ranges)
  else byEditor.delete(editor)
  if (!highlightsSupported()) return
  const reg = (CSS as unknown as { highlights: Registry }).highlights
  const Ctor = (globalThis as unknown as { Highlight: new () => HL }).Highlight
  for (const name of NAMES) {
    const h = new Ctor()
    let n = 0
    for (const list of byEditor.values()) for (const x of list) if (x.category === name) (h.add(x.range), n++)
    if (n) reg.set('wa-' + name, h)
    else reg.delete('wa-' + name)
  }
}
