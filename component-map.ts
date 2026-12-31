/**
 * Component map: where every shared component, global style class and directive is used.
 * Built from the source at build time (and on every dev reload), so it can never go stale.
 * Read in the app as `virtual:component-map` (the /uikit page); tested in src/features/uikit.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

export interface MapItem {
  name: string
  kind: 'component' | 'class' | 'directive' | 'api'
  /** where it is defined (for components) */
  file?: string
  /** files that use it, with how many times */
  uses: { file: string; n: number }[]
}

/** shared components outside components/ui that every screen may reuse */
const SHARED_ELSEWHERE = [
  'features/integrations/SegPills.vue',
  'features/integrations/MiniDialog.vue',
  'features/v4/SegTabs.vue',
  'features/todo/TodoRow.vue',
  'features/todo/ChecklistEditor.vue',
  'features/integrations/BranchTree.vue',
  'features/writing-assistant/WritingPopover.vue',
  'features/fitness/three/Exercise3DViewer.vue',
]
export const CLASSES = ['btn', 'btn-primary', 'btn-quiet', 'btn-danger', 'icon-btn', 'field', 'chip', 'label', 'glass', 'glass-strong']
const DIRECTIVES = ['v-writing', 'v-roving', 'v-swipe-tabs']
const APIS: [string, RegExp][] = [
  ['ui.openMenu', /\bui\.openMenu\(/g],
  ['ui.toast', /\bui\.toast\(/g],
  ['ui.open (dialogs)', /\bui\.open\(/g],
  ['copyText', /\bcopyText\(/g],
]

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) {
      if (f !== '__tests__' && f !== 'node_modules') walk(p, out)
    } else if (/\.(vue|ts)$/.test(f) && !/\.(test|spec)\.ts$|\.d\.ts$/.test(f)) out.push(p)
  }
  return out
}
const count = (s: string, re: RegExp) => (s.match(re) || []).length
const templateOf = (s: string) => {
  const a = s.indexOf('<template')
  const b = s.lastIndexOf('</template>')
  return a >= 0 && b > a ? s.slice(a, b) : ''
}
/** every class="…" / :class="…" value, so `.chip` in CSS or a comment doesn't count */
const classAttrs = (tpl: string) => [...tpl.matchAll(/(?:^|\s)(?::class|class)="([^"]*)"/g)].map((m) => m[1]).join(' ')

export function buildComponentMap(src: string): MapItem[] {
  const files = walk(src)
  const rel = (p: string) => relative(src, p).split('\\').join('/')
  const text = new Map(files.map((f) => [rel(f), readFileSync(f, 'utf8')]))
  // the reference page lists everything by design; it isn't a real use
  const skip = (f: string) => f.startsWith('features/uikit/')

  const comps = [
    ...readdirSync(join(src, 'components/ui')).filter((f) => f.endsWith('.vue')).map((f) => 'components/ui/' + f),
    ...SHARED_ELSEWHERE.filter((f) => text.has(f)),
  ]
  const items: MapItem[] = []
  for (const file of comps) {
    const name = file.split('/').pop()!.replace('.vue', '')
    const re = new RegExp(`<${name}[\\s/>]`, 'g')
    const uses = [...text].filter(([f]) => f !== file && f.endsWith('.vue') && !skip(f)).map(([f, s]) => ({ file: f, n: count(templateOf(s), re) })).filter((u) => u.n)
    items.push({ name, kind: 'component', file, uses })
  }
  for (const c of CLASSES) {
    const re = new RegExp(`(^|[\\s'"\`{])${c.replace('-', '\\-')}(?=[\\s'"\`}:]|$)`, 'g')
    const uses = [...text].filter(([f]) => f.endsWith('.vue') && !skip(f)).map(([f, s]) => ({ file: f, n: count(classAttrs(templateOf(s)), re) })).filter((u) => u.n)
    items.push({ name: '.' + c, kind: 'class', file: 'styles/main.css', uses })
  }
  for (const d of DIRECTIVES) {
    const re = new RegExp(`\\s${d}[\\s=>]`, 'g')
    const uses = [...text].filter(([f]) => f.endsWith('.vue') && !skip(f)).map(([f, s]) => ({ file: f, n: count(templateOf(s), re) })).filter((u) => u.n)
    items.push({ name: d, kind: 'directive', uses })
  }
  for (const [name, re] of APIS) {
    const uses = [...text].filter(([f]) => !skip(f)).map(([f, s]) => ({ file: f, n: count(s, re) })).filter((u) => u.n)
    items.push({ name, kind: 'api', uses })
  }
  for (const it of items) it.uses.sort((a, b) => a.file.localeCompare(b.file))
  return items
}

/** `virtual:component-map` → the map as JSON, rebuilt when a source file changes */
export function componentMap(src: string): Plugin {
  const ID = 'virtual:component-map'
  const RID = '\0' + ID
  return {
    name: 'astra-component-map',
    resolveId: (id) => (id === ID ? RID : null),
    load(id) {
      if (id !== RID) return null
      return `export default ${JSON.stringify(buildComponentMap(src))}`
    },
    handleHotUpdate({ file, server }) {
      if (!file.startsWith(src)) return
      const m = server.moduleGraph.getModuleById(RID)
      if (m) server.moduleGraph.invalidateModule(m)
    },
  }
}
