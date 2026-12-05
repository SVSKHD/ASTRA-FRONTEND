/**
 * Visual (WYSIWYG) editing for Markdown notes: Markdown → clean editable HTML, and the edited
 * DOM → Markdown again. The note is still stored as Markdown (export, import, checklist → tasks
 * and the preview all keep working).
 *
 * Edited visually: paragraphs, headings, bold / italic / strike / inline code, links, images,
 * [[wiki links]], bullet / numbered / task lists (nested), quotes, code blocks, rules.
 * Kept exactly as written (shown rendered, edited in Source): tables, $$ math $$, :::details,
 * [TOC], mermaid, inline $math$.
 *
 * Every piece of user text is escaped; only http(s)/mailto/# links and http(s) images are emitted.
 */
import { escapeHtml as esc } from '@/lib/util'
import { md2html } from './markdown'

const enc = (s: string) => encodeURIComponent(s)
const dec = (s: string | null | undefined) => {
  try {
    return decodeURIComponent(s || '')
  } catch {
    return s || ''
  }
}

/** Inline Markdown → editable HTML (mirrors markdown.ts `inl`, without inline styles). */
export function inlineToHtml(s: string): string {
  const keep: string[] = []
  const hold = (html: string) => '\u0000' + (keep.push(html) - 1) + '\u0000'
  s = s.replace(/`([^`]+)`/g, (_m, c: string) => hold(`<code>${esc(c)}</code>`))
  s = s.replace(/\$([^$\n]+)\$/g, (m: string) => hold(`<span class="md-raw-inline" contenteditable="false" data-raw="${enc(m)}">${esc(m)}</span>`))
  s = esc(s)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a: string, u: string) =>
    /^https?:\/\//.test(u) ? hold(`<img src="${u}" alt="${a}">`) : hold(`<span class="md-raw-inline" contenteditable="false" data-raw="${enc(m)}">${m}</span>`),
  )
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t: string, u: string) => (/^(https?:|mailto:|#)/.test(u) ? `<a href="${u}">${t}</a>` : t))
  s = s
    .replace(/\[\[([^\]]+)\]\]/g, '<span data-wiki="1">$1</span>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/(^|\s)_([^_]+)_/g, '$1<em>$2</em>')
  return s.replace(/\u0000(\d+)\u0000/g, (_m, n: string) => keep[+n])
}

const isBlockStart = (l: string) => /^(#{1,6}\s|```|>|\$\$|:::|\s*([-*+]|\d+\.)\s|\s*\|)/.test(l) || /^(-{3,}|\*{3,})\s*$/.test(l.trim()) || /^\s*\[TOC\]\s*$/i.test(l)

/** A block kept exactly as written; shown rendered, not editable here. */
function rawBlock(src: string, label: string): string {
  const codes: string[] = []
  return `<div class="md-raw" contenteditable="false" data-raw="${enc(src)}"><span class="md-raw-label">${esc(label)} · edit in Source</span>${md2html(src, codes)}</div>`
}

/** Markdown → editable HTML. */
export function mdToEditor(src: string | null | undefined): string {
  const L = String(src || '').replace(/\r/g, '').split('\n')
  const out: string[] = []
  let i = 0
  while (i < L.length) {
    const l = L[i]
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim()
      const buf: string[] = []
      i++
      while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++])
      i++
      if (lang === 'mermaid') out.push(rawBlock('```mermaid\n' + buf.join('\n') + '\n```', 'Diagram'))
      else out.push(`<pre data-lang="${esc(lang)}"><code>${esc(buf.join('\n')) || '<br>'}</code></pre>`)
      continue
    }
    if (/^\$\$/.test(l) || /^:::details/.test(l)) {
      const math = /^\$\$/.test(l)
      const buf = [l]
      i++
      while (i < L.length && !(math ? /^\$\$/.test(L[i]) : /^:::\s*$/.test(L[i]))) buf.push(L[i++])
      if (i < L.length) buf.push(L[i++])
      out.push(rawBlock(buf.join('\n'), math ? 'Math' : 'Details'))
      continue
    }
    if (/^\s*\[TOC\]\s*$/i.test(l)) {
      out.push(`<div class="md-raw" contenteditable="false" data-raw="${enc(l.trim())}"><span class="md-raw-label">Table of contents · shown in Preview</span></div>`)
      i++
      continue
    }
    if (/^#{1,6}\s/.test(l)) {
      const n = l.match(/^#+/)![0].length
      out.push(`<h${n}>${inlineToHtml(l.slice(n).trim()) || '<br>'}</h${n}>`)
      i++
      continue
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(l.trim())) {
      out.push('<hr>')
      i++
      continue
    }
    if (/^>\s?/.test(l)) {
      const buf: string[] = []
      while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, ''))
      out.push(`<blockquote>${mdToEditor(buf.join('\n')) || '<p><br></p>'}</blockquote>`)
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}/.test(L[i + 1])) {
      const buf: string[] = []
      while (i < L.length && /^\s*\|/.test(L[i])) buf.push(L[i++])
      out.push(rawBlock(buf.join('\n'), 'Table'))
      continue
    }
    if (/^\s*([-*+]|\d+\.)\s/.test(l)) {
      const items: { ind: number; ord: boolean; t: string }[] = []
      while (i < L.length && /^\s*([-*+]|\d+\.)\s/.test(L[i])) {
        const m = L[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/)!
        items.push({ ind: m[1].length, ord: /\d/.test(m[2]), t: m[3] })
        i++
      }
      let h = ''
      const st: { ind: number; tag: string }[] = []
      items.forEach((it) => {
        while (st.length && st[st.length - 1].ind > it.ind) h += '</li></' + st.pop()!.tag + '>'
        const top = st[st.length - 1]
        if (!top || it.ind > top.ind) {
          const tag = it.ord ? 'ol' : 'ul'
          st.push({ ind: it.ind, tag })
          h += `<${tag}>`
        } else h += '</li>'
        const ck = it.t.match(/^\[( |x|X)\]\s*(.*)$/)
        h += ck
          ? `<li data-task="${ck[1] === ' ' ? 0 : 1}"><input type="checkbox" contenteditable="false"${ck[1] === ' ' ? '' : ' checked'}>${inlineToHtml(ck[2]) || '<br>'}`
          : `<li>${inlineToHtml(it.t) || '<br>'}`
      })
      while (st.length) h += '</li></' + st.pop()!.tag + '>'
      out.push(h)
      continue
    }
    if (!l.trim()) {
      i++
      continue
    }
    const buf: string[] = []
    while (i < L.length && L[i].trim() && !isBlockStart(L[i])) buf.push(L[i++])
    if (!buf.length) buf.push(L[i++])
    out.push(`<p>${inlineToHtml(buf.join(' '))}</p>`)
  }
  return out.join('')
}

// ── DOM → Markdown ─────────────────────────────────────────────────────────

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'LI'])
const isEl = (n: Node): n is HTMLElement => n.nodeType === 1
const clean = (s: string) => s.replace(/ /g, ' ').replace(/​/g, '')

/** Inline content of an element → Markdown. */
export function inlineToMd(node: Node): string {
  let out = ''
  node.childNodes.forEach((c) => {
    if (c.nodeType === 3) {
      out += clean(c.textContent || '')
      return
    }
    if (!isEl(c)) return
    const t = c.tagName
    if (c.dataset.raw !== undefined && c.classList.contains('md-raw-inline')) return void (out += dec(c.dataset.raw))
    if (t === 'INPUT' || (BLOCKS.has(t) && t !== 'DIV' && t !== 'P')) return
    const inner = inlineToMd(c)
    const wrap = (m: string) => {
      // keep the marker tight around the text: "** bold **" would not render
      const lead = inner.match(/^\s*/)![0]
      const trail = inner.match(/\s*$/)![0]
      const core = inner.trim()
      out += core ? lead + m + core + m + trail : inner
    }
    if (t === 'STRONG' || t === 'B') wrap('**')
    else if (t === 'EM' || t === 'I') wrap('*')
    else if (t === 'S' || t === 'STRIKE' || t === 'DEL') wrap('~~')
    else if (t === 'CODE') out += inner ? '`' + c.textContent!.replace(/`/g, "'") + '`' : ''
    else if (t === 'A') {
      const href = c.getAttribute('href') || ''
      out += /^(https?:|mailto:|#)/.test(href) && inner.trim() ? `[${inner.trim()}](${href})` : inner
    } else if (t === 'IMG') {
      const src = c.getAttribute('src') || ''
      if (/^https?:\/\//.test(src)) out += `![${c.getAttribute('alt') || ''}](${src})`
    } else if (t === 'BR') out += '\n'
    else if (c.dataset.wiki !== undefined) out += inner ? `[[${inner}]]` : ''
    else if (t === 'P' || t === 'DIV') out += (out && !/\s$/.test(out) ? ' ' : '') + inner
    else out += inner
  })
  return out
}

/** One paragraph's text: line breaks inside a paragraph become spaces (as the renderer does). */
const para = (s: string) =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .join(' ')

function listToMd(el: HTMLElement, depth: number): string[] {
  const lines: string[] = []
  const ord = el.tagName === 'OL'
  let n = 0
  el.childNodes.forEach((c) => {
    if (!isEl(c)) return
    if (c.tagName === 'UL' || c.tagName === 'OL') return void lines.push(...listToMd(c, depth + 1))
    if (c.tagName !== 'LI') return
    n++
    const box = c.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null
    const task = box || c.dataset.task !== undefined
    const done = box ? box.checked : c.dataset.task === '1'
    const text = para(inlineToMd(c))
    const mark = (ord ? `${n}.` : '-') + ' ' + (task ? `[${done ? 'x' : ' '}] ` : '')
    lines.push('  '.repeat(depth) + mark + text)
    c.childNodes.forEach((g) => {
      if (isEl(g) && (g.tagName === 'UL' || g.tagName === 'OL')) lines.push(...listToMd(g, depth + 1))
    })
  })
  return lines
}

/** The edited DOM → Markdown. */
export function editorToMd(root: HTMLElement): string {
  const blocks: string[] = []
  let loose = ''
  const flush = () => {
    const t = para(loose)
    if (t) blocks.push(t)
    loose = ''
  }
  root.childNodes.forEach((c) => {
    if (c.nodeType === 3) return void (loose += clean(c.textContent || ''))
    if (!isEl(c)) return
    const t = c.tagName
    if (!BLOCKS.has(t) && !(c.dataset.raw !== undefined && c.classList.contains('md-raw'))) {
      loose += t === 'BR' ? '\n' : inlineToMd({ childNodes: [c] } as unknown as Node)
      return
    }
    flush()
    if (c.classList.contains('md-raw')) return void blocks.push(dec(c.dataset.raw))
    if (/^H[1-6]$/.test(t)) {
      const txt = para(inlineToMd(c))
      if (txt) blocks.push('#'.repeat(+t[1]) + ' ' + txt)
    } else if (t === 'UL' || t === 'OL') {
      const lines = listToMd(c, 0)
      if (lines.length) blocks.push(lines.join('\n'))
    } else if (t === 'BLOCKQUOTE') {
      const inner = editorToMd(c)
      if (inner) blocks.push(inner.split('\n').map((x) => (x ? '> ' + x : '>')).join('\n'))
    } else if (t === 'PRE') {
      const code = (c.textContent || '').replace(/ /g, ' ').replace(/\n$/, '')
      blocks.push('```' + (c.dataset.lang || '') + '\n' + code + '\n```')
    } else if (t === 'HR') blocks.push('---')
    else if (t === 'TABLE') blocks.push(para(c.textContent || ''))
    else {
      // P / DIV (and stray LI): a paragraph; a DIV holding blocks (pasted content) recurses
      const nested = [...c.children].some((x) => BLOCKS.has(x.tagName) && x.tagName !== 'DIV' && x.tagName !== 'P') || c.querySelector(':scope > .md-raw')
      const txt = nested ? editorToMd(c) : para(inlineToMd(c))
      if (txt) blocks.push(txt)
    }
  })
  flush()
  return blocks.join('\n\n')
}

/** Formatting commands the visual editor's toolbar sends. */
export type VisualCmd = 'bold' | 'italic' | 'strike' | 'code' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'task' | 'quote' | 'codeblock' | 'link' | 'hr'
export const VISUAL_TOOLS: [VisualCmd, string, string][] = [
  ['bold', 'format_bold', 'Bold'],
  ['italic', 'format_italic', 'Italic'],
  ['strike', 'strikethrough_s', 'Strikethrough'],
  ['code', 'code', 'Inline code'],
  ['h1', 'format_h1', 'Heading 1'],
  ['h2', 'format_h2', 'Heading 2'],
  ['h3', 'format_h3', 'Heading 3'],
  ['ul', 'format_list_bulleted', 'Bulleted list'],
  ['ol', 'format_list_numbered', 'Numbered list'],
  ['task', 'checklist', 'Checklist'],
  ['quote', 'format_quote', 'Quote'],
  ['codeblock', 'data_object', 'Code block'],
  ['link', 'link', 'Link'],
  ['hr', 'horizontal_rule', 'Divider'],
]
