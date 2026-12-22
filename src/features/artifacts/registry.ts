/**
 * Artifact renderers: how each kind is previewed. The chat engine knows nothing about them; new
 * kinds (charts, 3D, CAD…) register here without touching chat.
 *
 * Generated web content runs only inside `sandboxDoc()`: an iframe with `sandbox="allow-scripts"`
 * and no `allow-same-origin` (an opaque origin: no Astra cookies, storage, credentials or parent
 * page), plus a CSP that blocks every network request, form, navigation and plugin. Generated
 * backend code is never executed anywhere.
 */
import { escapeHtml } from '@/lib/util'
import { md2html } from '@/features/notes/markdown'
import type { ArtifactKind } from '@/services/aiWorkspace'

export type Preview =
  /** run in the sandboxed iframe */
  | { mode: 'sandbox'; doc: string }
  /** safe, escaped HTML rendered in the app */
  | { mode: 'html'; html: string }
  /** no live preview; say why */
  | { mode: 'none'; reason: string }

export interface ArtifactRenderer {
  label: string
  icon: string
  /** file extension for downloads */
  ext: string
  mime: string
  preview(content: string, ctx: { mermaid?: string | null }): Preview | Promise<Preview>
  /** needs the mermaid bundle */
  needsMermaid?: boolean
}

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; " +
  "connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'"

/** A complete document for the sandbox: CSP first, then the content. */
export function sandboxDoc(body: string, opts: { head?: string; full?: boolean } = {}): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">`
  if (opts.full) {
    // a whole HTML page: put the CSP before anything it contains can run
    const doc = body.trim()
    if (/<head[^>]*>/i.test(doc)) return doc.replace(/<head[^>]*>/i, (m) => m + meta)
    if (/<html[^>]*>/i.test(doc)) return doc.replace(/<html[^>]*>/i, (m) => m + '<head>' + meta + '</head>')
    return '<!doctype html><html><head>' + meta + '</head><body>' + doc + '</body></html>'
  }
  return `<!doctype html><html><head>${meta}<style>html,body{margin:0;padding:16px;font-family:system-ui,sans-serif;color:#222;background:#fff}@media (prefers-color-scheme:dark){html,body{color:#eee;background:#151515}}</style>${opts.head ?? ''}</head><body>${body}</body></html>`
}

function csvTable(src: string): string {
  const sep = src.includes('\t') && !src.includes(',') ? '\t' : ','
  const rows = src
    .trim()
    .split(/\r?\n/)
    .slice(0, 2000)
    .map((l) => {
      const out: string[] = []
      let cur = ''
      let q = false
      for (let i = 0; i < l.length; i++) {
        const c = l[i]
        if (q) {
          if (c === '"' && l[i + 1] === '"') (cur += '"'), i++
          else if (c === '"') q = false
          else cur += c
        } else if (c === '"') q = true
        else if (c === sep) out.push(cur), (cur = '')
        else cur += c
      }
      out.push(cur)
      return out
    })
  const [head, ...body] = rows
  const cell = 'padding:6px 10px;border-bottom:1px solid var(--sep);text-align:left;white-space:nowrap'
  return `<div style="overflow:auto"><table style="border-collapse:collapse;font-size:.88em"><thead><tr>${(head ?? []).map((h) => `<th style="${cell};font-weight:650">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td style="${cell}">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}

const NO_COMPONENT = 'Live preview of components needs a build step that isn’t in Astra yet. Copy or download the source to run it.'

export const renderers: Record<string, ArtifactRenderer> = {
  html: { label: 'Web page', icon: 'web', ext: 'html', mime: 'text/html', preview: (c) => ({ mode: 'sandbox', doc: sandboxDoc(c, { full: true }) }) },
  svg: {
    label: 'SVG',
    icon: 'image',
    ext: 'svg',
    mime: 'image/svg+xml',
    // as an image: scripts inside an SVG never run this way
    preview: (c) => ({ mode: 'sandbox', doc: sandboxDoc(`<img alt="" style="max-width:100%" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(c)}">`) }),
  },
  mermaid: {
    label: 'Diagram',
    icon: 'account_tree',
    ext: 'mmd',
    mime: 'text/plain',
    needsMermaid: true,
    preview: (c, ctx) =>
      ctx.mermaid
        ? {
            mode: 'sandbox',
            doc: sandboxDoc(`<pre class="mermaid">${escapeHtml(c)}</pre><p id="err" style="color:#c33;font:13px monospace"></p>`, {
              head: `<script>${ctx.mermaid.replace(/<\/script/gi, '<\\/script')}</script><script>window.addEventListener('load',function(){try{mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'default'});mermaid.run().catch(function(e){document.getElementById('err').textContent=String(e&&e.message||e)})}catch(e){document.getElementById('err').textContent=String(e)}})</script>`,
            }),
          }
        : { mode: 'none', reason: 'Loading the diagram renderer…' },
  },
  markdown: { label: 'Document', icon: 'article', ext: 'md', mime: 'text/markdown', preview: (c) => ({ mode: 'html', html: md2html(c, []) }) },
  document: { label: 'Document', icon: 'description', ext: 'md', mime: 'text/markdown', preview: (c) => ({ mode: 'html', html: md2html(c, []) }) },
  table: { label: 'Table', icon: 'table', ext: 'csv', mime: 'text/csv', preview: (c) => ({ mode: 'html', html: csvTable(c) }) },
  json: {
    label: 'JSON',
    icon: 'data_object',
    ext: 'json',
    mime: 'application/json',
    preview: (c) => {
      try {
        return { mode: 'html', html: `<pre style="margin:0;font:12.5px/1.55 'Geist Mono',ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(JSON.stringify(JSON.parse(c), null, 2))}</pre>` }
      } catch (e) {
        return { mode: 'none', reason: 'This isn’t valid JSON: ' + (e as Error).message }
      }
    },
  },
  vue: { label: 'Vue component', icon: 'widgets', ext: 'vue', mime: 'text/plain', preview: () => ({ mode: 'none', reason: NO_COMPONENT }) },
  react: { label: 'React component', icon: 'widgets', ext: 'tsx', mime: 'text/plain', preview: () => ({ mode: 'none', reason: NO_COMPONENT }) },
  chart: { label: 'Chart', icon: 'monitoring', ext: 'json', mime: 'application/json', preview: () => ({ mode: 'none', reason: 'Chart preview will come with a chart renderer; the data is in Source.' }) },
  code: { label: 'Code', icon: 'code', ext: 'txt', mime: 'text/plain', preview: () => ({ mode: 'none', reason: 'Code isn’t run in Astra. See Source; copy or download it.' }) },
}
/** Add a renderer for a new artifact kind (charts, 3D, CAD…). */
export function registerRenderer(kind: string, r: ArtifactRenderer) {
  renderers[kind] = r
}
export const rendererFor = (kind: ArtifactKind | string) => renderers[kind] ?? renderers.code
const LANG_EXT: Record<string, string> = { ts: 'ts', typescript: 'ts', js: 'js', javascript: 'js', py: 'py', python: 'py', go: 'go', rs: 'rs', rust: 'rs', java: 'java', sql: 'sql', sh: 'sh', bash: 'sh', css: 'css', yaml: 'yml', yml: 'yml' }
export const extFor = (kind: string, language: string | null) => (kind === 'code' && language ? LANG_EXT[language.toLowerCase()] ?? 'txt' : rendererFor(kind).ext)

let mermaidSrc: Promise<string> | null = null
/** The mermaid bundle as text, to inline into the sandbox (it never runs in the app itself). */
export const loadMermaid = () => (mermaidSrc ??= import('mermaid/dist/mermaid.min.js?raw').then((m) => m.default as string))
