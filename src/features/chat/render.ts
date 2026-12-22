/**
 * Chat message rendering: Markdown (the notes renderer, everything escaped), math through KaTeX
 * (loaded on first use, `trust: false`), and artifact detection. Fenced blocks that deserve their
 * own workspace (HTML, SVG, Vue/React, Mermaid, longer code, JSON, CSV) become artifact cards; while
 * a reply is still streaming, an unclosed artifact block shows as "being written" with its size.
 */
import { md2html } from '@/features/notes/markdown'
import type { ArtifactKind } from '@/services/aiWorkspace'
import { escapeHtml } from '@/lib/util'

export interface DetectedArtifact {
  /** stable within a message: the block's position */
  index: number
  kind: ArtifactKind
  language: string
  title: string
  content: string
  lines: number
  complete: boolean
}
export interface Rendered {
  html: string
  codes: string[]
  artifacts: DetectedArtifact[]
}

const PREVIEW: Record<string, ArtifactKind> = {
  html: 'html', htm: 'html', svg: 'svg', mermaid: 'mermaid', vue: 'vue', jsx: 'react', tsx: 'react', react: 'react',
  json: 'json', csv: 'table', tsv: 'table', markdown: 'markdown', md: 'markdown', chart: 'chart',
}
/** fenced blocks at least this long become code artifacts even without a preview */
const CODE_LINES = 14

function classify(lang: string, body: string): ArtifactKind | null {
  const l = lang.toLowerCase().split(/\s+/)[0]
  const lines = body.split('\n').length
  const k = PREVIEW[l]
  if (k === 'html' || k === 'svg' || k === 'mermaid' || k === 'vue' || k === 'react' || k === 'chart') return k
  if (k === 'json') return lines >= 8 ? 'json' : null
  if (k === 'table') return 'table'
  if (k === 'markdown') return lines >= 10 ? 'markdown' : null
  if (/^<!doctype html|^<html[\s>]/i.test(body.trim())) return 'html'
  return lines >= CODE_LINES ? 'code' : null
}
function titleFor(kind: ArtifactKind, lang: string, body: string): string {
  const named = lang.match(/title=["']([^"']+)["']/)
  if (named) return named[1]
  if (kind === 'html') return body.match(/<title>([^<]{1,80})<\/title>/i)?.[1]?.trim() || 'Web page'
  if (kind === 'mermaid') return 'Diagram'
  if (kind === 'svg') return 'Image'
  if (kind === 'json') return 'JSON data'
  if (kind === 'table') return 'Table'
  if (kind === 'vue') return body.match(/name:\s*['"]([^'"]+)/)?.[1] || 'Vue component'
  if (kind === 'react') return body.match(/(?:function|const)\s+([A-Z]\w+)/)?.[1] || 'React component'
  const fn = body.match(/(?:function|class|def)\s+([A-Za-z_]\w+)/)?.[1]
  return fn ? `${fn} (${lang || 'code'})` : `${lang || 'Code'} snippet`
}

/** Split out artifact blocks; the rest is Markdown. Placeholders mark where cards go. */
export function detect(text: string, streaming: boolean): { md: string; artifacts: DetectedArtifact[] } {
  const lines = text.replace(/\r/g, '').split('\n')
  const out: string[] = []
  const artifacts: DetectedArtifact[] = []
  let i = 0
  while (i < lines.length) {
    const m = lines[i].match(/^```\s*([^`]*)$/)
    if (!m) {
      out.push(lines[i++])
      continue
    }
    const lang = m[1].trim()
    const start = i
    const buf: string[] = []
    i++
    while (i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i++])
    const closed = i < lines.length
    if (closed) i++
    const body = buf.join('\n')
    const kind = classify(lang, body) ?? (!closed && streaming && PREVIEW[lang.toLowerCase().split(/\s+/)[0]] ? PREVIEW[lang.toLowerCase().split(/\s+/)[0]] : null)
    if (kind && (closed || streaming)) {
      const index = artifacts.length
      artifacts.push({ index, kind, language: lang.split(/\s+/)[0] || kind, title: titleFor(kind, lang, body), content: body, lines: buf.length, complete: closed })
      out.push(`\u0002ART${index}\u0002`)
    } else {
      out.push(...lines.slice(start, i))
    }
  }
  return { md: out.join('\n'), artifacts }
}

/* ---------- math ---------- */
type Katex = { renderToString(tex: string, o: Record<string, unknown>): string }
let katex: Katex | null = null
let katexLoading: Promise<void> | null = null
const listeners = new Set<() => void>()
export const hasMath = (s: string) => /\$\$[\s\S]+?\$\$|(^|[^\\$\w])\$[^\s$][^$\n]*?\$(?!\w)/.test(s)
/** Load KaTeX once (its own chunk + stylesheet); `onMathReady` re-renders open messages. */
export function loadMath() {
  if (katex || katexLoading) return katexLoading
  katexLoading = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => {
    katex = (m as unknown as { default: Katex }).default
    for (const f of listeners) f()
  })
  return katexLoading
}
export const onMathReady = (f: () => void) => (listeners.add(f), () => listeners.delete(f))
function tex(src: string, display: boolean) {
  if (!katex) return `<code>${escapeHtml(src)}</code>`
  try {
    return katex.renderToString(src, { displayMode: display, throwOnError: false, trust: false, strict: 'ignore', output: 'htmlAndMathml' })
  } catch {
    return `<code>${escapeHtml(src)}</code>`
  }
}

/** Markdown (with math and artifact placeholders) → safe HTML. */
export function render(text: string, streaming: boolean): Rendered {
  const { md, artifacts } = detect(text, streaming)
  const maths: string[] = []
  // math first, so Markdown doesn't touch it; code spans and fences keep their dollars
  let src = md.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, (m) => m.replace(/\$/g, '\u0003'))
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, t: string) => `\n\u0004M${maths.push(tex(t.trim(), true)) - 1}\u0004\n`)
  src = src.replace(/(^|[^\\$\w])\$([^\s$][^$\n]*?)\$(?!\w)/g, (_m, pre: string, t: string) => `${pre}\u0004m${maths.push(tex(t, false)) - 1}\u0004`)
  src = src.replace(/\u0003/g, '$')
  const codes: string[] = []
  let html = md2html(src, codes)
  html = html
    .replace(/<p[^>]*>\s*\u0004M(\d+)\u0004\s*<\/p>/g, (_m, n: string) => `<div class="chat-math">${maths[+n]}</div>`)
    .replace(/\u0004[Mm](\d+)\u0004/g, (_m, n: string) => maths[+n])
    .replace(/<p[^>]*>\s*\u0002ART(\d+)\u0002\s*<\/p>|\u0002ART(\d+)\u0002/g, (_m, a: string, b: string) => `<div data-artifact="${a ?? b}"></div>`)
  return { html, codes, artifacts }
}
