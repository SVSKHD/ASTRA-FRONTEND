/**
 * Formatting that came with a paste (a web page, a chat answer, Word, Google Docs) → Markdown.
 * The HTML is parsed inertly and only read; the result is used only when it holds the same words
 * as the plain text, so nothing hidden in the page comes along and nothing goes missing.
 */
import { sameWords } from './format'
import { editorToMd, inlineToMd } from './mdVisual'

const STRUCTURE = 'h1,h2,h3,h4,h5,h6,li,table,pre,blockquote'

export function htmlToMd(html: string, plain: string): string | null {
  if (!html) return null
  const body = new DOMParser().parseFromString(html, 'text/html').body
  if (!body.querySelector(STRUCTURE)) return null
  body.querySelectorAll('script,style,template,button,svg,meta,link,title').forEach((x) => x.remove())
  const swap = (el: Element, tag: string) => {
    const d = body.ownerDocument.createElement(tag)
    d.append(...el.childNodes)
    el.replaceWith(d)
  }
  // wrappers the editor doesn't know (and the <b> Google Docs puts around everything)
  ;[...body.querySelectorAll('article,section,main,header,footer,aside,nav,figure,figcaption,dl,dt,dd,form')].forEach((x) => swap(x, 'div'))
  ;[...body.querySelectorAll('b,strong,span,a,font')].forEach((x) => x.querySelector(STRUCTURE + ',p,div') && swap(x, 'div'))
  const tables: string[] = []
  for (const t of [...body.querySelectorAll('table')]) {
    if (t.querySelector('table')) return null
    const rows = [...t.rows].map((r) => [...r.cells].map((c) => inlineToMd(c).replace(/\s+/g, ' ').trim()))
    const w = Math.max(0, ...rows.map((r) => r.length))
    if (!w || rows.flat().some((c) => c.includes('|'))) return null
    const row = (r: string[]) => '| ' + Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ') + ' |'
    const p = body.ownerDocument.createElement('p')
    p.textContent = `\uE000${tables.push([row(rows[0]), '|' + '---|'.repeat(w), ...rows.slice(1).map(row)].join('\n')) - 1}\uE000`
    t.replaceWith(p)
  }
  const md = editorToMd(body).replace(/\uE000(\d+)\uE000/g, (_m, i: string) => tables[+i])
  // link addresses and list numbers are not in the plain text of every app
  const bare = (s: string) => s.replace(/\]\([^)\s]+\)/g, ']').replace(/^\s*(?:[-*•]\s+)?\d{1,3}[.)]\s+/gm, '')
  return md && sameWords(bare(md), bare(plain)) ? md : null
}
