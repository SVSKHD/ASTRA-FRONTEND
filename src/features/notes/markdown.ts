/**
 * Markdown rendering for Markdown notes, consolidated notes and version previews.
 * Ported from the prototype (hlc / inl / md2html / mdPlain / NT). The output HTML,
 * inline styles included, is identical to the prototype because it is rendered
 * with innerHTML. All user text is escaped; only http(s)/mailto/# links and
 * http(s) images are emitted.
 */
import { escapeHtml as esc, stripHtml } from '@/lib/util'
import type { Note } from '@/types'

const MONO = "'Geist Mono',ui-monospace,monospace"

/** Tiny syntax highlighter for fenced code (keywords, strings, comments). */
export const hlc = (code: string) => {
  let h = esc(code)
  h = h.replace(
    /\b(const|let|function|return|if|else|for|while|import|from|export|class|new|await|async|def|print|True|False|None|true|false|null)\b/g,
    '<span style="color:var(--accent)">$1</span>',
  )
  h = h.replace(/(&quot;[^&\n]*?&quot;|'[^'\n]*?')/g, '<span style="color:var(--ok)">$1</span>')
  h = h.replace(/(\/\/[^\n]*|#[^\n]*)/g, '<span style="color:var(--text3)">$1</span>')
  return h
}

/** Inline Markdown: code, images, links, [[wiki]], bold, strike, italics, $math$. */
export function inl(s: string): string {
  const codes: string[] = []
  s = s.replace(/`([^`]+)`/g, (_m, c: string) => '\u0000' + (codes.push(c) - 1) + '\u0000')
  s = esc(s)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, a: string, u: string) =>
    /^https?:\/\//.test(u)
      ? `<img src="${u}" alt="${a}" style="max-width:100%;border-radius:8px">`
      : `<span style="color:var(--text3)">[image: ${a}]</span>`,
  )
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t: string, u: string) =>
    /^(https?:|mailto:|#)/.test(u) ? `<a href="${u}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">${t}</a>` : t,
  )
  s = s
    .replace(/\[\[([^\]]+)\]\]/g, '<span style="color:var(--accent);font-weight:550">$1</span>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/(^|\s)_([^_]+)_/g, '$1<em>$2</em>')
    .replace(/\$([^$]+)\$/g, `<span style="font-family:${MONO};font-style:italic">$1</span>`)
  return s.replace(
    /\u0000(\d+)\u0000/g,
    (_m, n: string) =>
      `<code style="font-family:${MONO};font-size:.86em;background:var(--fill);padding:.1em .35em;border-radius:5px">${esc(codes[+n])}</code>`,
  )
}

/** True when a line starts a block (so a paragraph stops before it). */
export const isBlock = (l: string) =>
  /^(#{1,6}\s|```|>|\$\$|:::|\s*([-*+]|\d+\.)\s|\s*\|)/.test(l) || /^(-{3,}|\*{3,})\s*$/.test(l.trim())

const HS = ['1.55em', '1.3em', '1.12em', '1em', '.95em', '.9em']

/**
 * Markdown → HTML. `codes` collects fenced code bodies; each code block's Copy
 * button carries `data-copy="<index>"` into that array.
 */
export function md2html(src: string | null | undefined, codes: string[]): string {
  const L = String(src || '').replace(/\r/g, '').split('\n')
  const out: string[] = []
  const heads: { n: number; t: string; id: string }[] = []
  let i = 0
  while (i < L.length) {
    const l = L[i]
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim()
      const buf: string[] = []
      i++
      while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++])
      i++
      const code = buf.join('\n')
      if (lang === 'mermaid') {
        out.push(
          `<div style="margin:.8em 0;padding:12px 14px;border-radius:10px;border:1px dashed var(--text3);background:var(--fill)"><div style="font-size:.74em;color:var(--text3);margin-bottom:6px">Mermaid diagram · drawn by the diagram renderer in the app</div><pre style="margin:0;font-family:${MONO};font-size:.8em;white-space:pre-wrap">${esc(code)}</pre></div>`,
        )
        continue
      }
      const id = codes.push(code) - 1
      out.push(
        `<div style="position:relative;margin:.8em 0"><button data-copy="${id}" style="position:absolute;top:6px;right:6px;border:0;border-radius:6px;padding:3px 8px;font-size:11px;background:var(--glass-strong);color:var(--text2);cursor:pointer">Copy</button><pre style="margin:0;padding:12px 14px;border-radius:10px;background:var(--fill);overflow-x:auto;font-family:${MONO};font-size:.82em;line-height:1.55"><code>${hlc(code)}</code></pre>${lang ? `<span style="position:absolute;bottom:6px;right:10px;font-size:10px;color:var(--text3)">${esc(lang)}</span>` : ''}</div>`,
      )
      continue
    }
    if (/^\$\$/.test(l)) {
      const buf: string[] = []
      i++
      while (i < L.length && !/^\$\$/.test(L[i])) buf.push(L[i++])
      i++
      out.push(
        `<div style="margin:.8em 0;padding:10px;text-align:center;font-family:${MONO};font-style:italic;background:var(--fill);border-radius:10px">${esc(buf.join(' '))}</div>`,
      )
      continue
    }
    if (/^:::details/.test(l)) {
      const t = l.replace(/^:::details\s*/, '') || 'Details'
      const buf: string[] = []
      i++
      while (i < L.length && !/^:::\s*$/.test(L[i])) buf.push(L[i++])
      i++
      out.push(
        `<details style="margin:.6em 0;padding:8px 12px;border-radius:10px;background:var(--fill)"><summary style="cursor:pointer;font-weight:600">${inl(t)}</summary>${md2html(buf.join('\n'), codes)}</details>`,
      )
      continue
    }
    if (/^#{1,6}\s/.test(l)) {
      const n = l.match(/^#+/)![0].length
      const t = l.slice(n).trim()
      const id = 'h' + heads.length
      heads.push({ n, t, id })
      out.push(
        `<h${n} id="${id}" style="font-size:${HS[n - 1]};font-weight:${n < 3 ? 700 : 650};margin:1em 0 .4em;letter-spacing:-.01em;line-height:1.3">${inl(t)}</h${n}>`,
      )
      i++
      continue
    }
    if (/^\s*\[TOC\]\s*$/i.test(l)) {
      out.push('\u0001TOC\u0001')
      i++
      continue
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(l.trim())) {
      out.push('<hr style="border:0;border-top:1px solid var(--sep);margin:1em 0">')
      i++
      continue
    }
    if (/^>\s?/.test(l)) {
      const buf: string[] = []
      while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, ''))
      out.push(
        `<blockquote style="margin:.7em 0;padding:4px 14px;border-left:3px solid var(--accent);color:var(--text2)">${md2html(buf.join('\n'), codes)}</blockquote>`,
      )
      continue
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}/.test(L[i + 1])) {
      const row = (r: string) =>
        r
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim())
      const hd = row(l)
      const al = row(L[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'))
      i += 2
      const body: string[][] = []
      while (i < L.length && /^\s*\|/.test(L[i])) body.push(row(L[i++]))
      out.push(
        `<div style="overflow-x:auto;margin:.8em 0"><table style="border-collapse:collapse;width:100%;font-size:.92em"><thead><tr>${hd
          .map(
            (c, j) =>
              `<th style="text-align:${al[j] || 'left'};padding:7px 10px;border-bottom:1.5px solid var(--sep);font-weight:650">${inl(c)}</th>`,
          )
          .join('')}</tr></thead><tbody>${body
          .map(
            (r) =>
              `<tr>${r.map((c, j) => `<td style="text-align:${al[j] || 'left'};padding:7px 10px;border-bottom:1px solid var(--sep)">${inl(c)}</td>`).join('')}</tr>`,
          )
          .join('')}</tbody></table></div>`,
      )
      continue
    }
    if (/^\s*([-*+]|\d+\.)\s/.test(l)) {
      const lst: { ind: number; ord: boolean; t: string }[] = []
      while (i < L.length && /^\s*([-*+]|\d+\.)\s/.test(L[i])) {
        const m = L[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/)!
        lst.push({ ind: m[1].length, ord: /\d/.test(m[2]), t: m[3] })
        i++
      }
      let h = ''
      const st: { ind: number; tag: string }[] = []
      lst.forEach((it) => {
        while (st.length && st[st.length - 1].ind > it.ind) h += '</li></' + st.pop()!.tag + '>'
        const top = st[st.length - 1]
        if (!top || it.ind > top.ind) {
          const tag = it.ord ? 'ol' : 'ul'
          st.push({ ind: it.ind, tag })
          h += `<${tag} style="margin:.35em 0;padding-left:1.4em">`
        } else h += '</li>'
        const ck = it.t.match(/^\[( |x|X)\]\s+(.*)$/)
        h += ck
          ? `<li style="list-style:none;margin:.15em 0 .15em -1.3em;display:flex;gap:.5em;align-items:baseline"><span style="font-family:'Material Symbols Rounded';font-size:1.1em;line-height:1;color:${ck[1] === ' ' ? 'var(--text3)' : 'var(--accent)'}">${ck[1] === ' ' ? 'check_box_outline_blank' : 'check_box'}</span><span style="${ck[1] !== ' ' ? 'text-decoration:line-through;color:var(--text3)' : ''}">${inl(ck[2])}</span>`
          : `<li style="margin:.15em 0">${inl(it.t)}`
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
    while (i < L.length && L[i].trim() && !isBlock(L[i])) buf.push(L[i++])
    if (!buf.length) buf.push(L[i++])
    out.push(`<p style="margin:.55em 0;line-height:1.65;text-wrap:pretty">${inl(buf.join(' '))}</p>`)
  }
  return out
    .join('')
    .replace(
      '\u0001TOC\u0001',
      heads.length
        ? `<nav style="margin:.6em 0;padding:10px 14px;border-radius:10px;background:var(--fill);font-size:.9em"><div style="font-weight:650;margin-bottom:4px">Contents</div>${heads
            .map((h) => `<div style="padding-left:${(h.n - 1) * 12}px;color:var(--text2)">${inl(h.t)}</div>`)
            .join('')}</nav>`
        : '',
    )
}

/** Plain text of Markdown (for snippets, search and word counts). */
export const mdPlain = (s: string | null | undefined) =>
  String(s || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/[#>*_`~|]|\[TOC\]/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/:::details|:::/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Plain text of any note. */
export const NT = (n: Pick<Note, 'kind' | 'md' | 'body'>) => (n.kind === 'md' ? mdPlain(n.md) : stripHtml(n.body))
export const noteText = NT

/** Open `- [ ]` checklist items in Markdown. */
export const openChecklist = (md: string) =>
  (md.match(/^\s*[-*]\s+\[ \]\s+.+$/gm) || []).map((l) => l.replace(/^\s*[-*]\s+\[ \]\s+/, '').trim())

/**
 * Toggle the `index`-th task-list item (`- [ ]` / `- [x]`) in Markdown source, counting
 * in the same order md2html renders them (code fences skipped, quotes included).
 * Returns the new source, or null when there is no such item.
 */
export function toggleChecklistItem(md: string, index: number): string | null {
  const L = md.split('\n')
  let fence = false
  let n = 0
  for (let i = 0; i < L.length; i++) {
    const raw = L[i].replace(/^(>\s?)+/, '')
    if (/^```/.test(raw)) {
      fence = !fence
      continue
    }
    if (fence) continue
    const m = L[i].match(/^((?:>\s?)*\s*(?:[-*+]|\d+\.)\s+\[)( |x|X)(\]\s+.*)$/)
    if (!m) continue
    if (n++ === index) {
      L[i] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3]
      return L.join('\n')
    }
  }
  return null
}

/** Paint rendered Markdown into an element; returns the code blocks for Copy buttons. */
export function paintMarkdown(el: HTMLElement, src: string): string[] {
  const codes: string[] = []
  el.innerHTML = md2html(src, codes) || '<p style="color:var(--text3)">Nothing to preview yet</p>'
  return codes
}
