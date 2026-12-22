import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildComponentMap } from './component-map'

const SRC = join(__dirname, 'src')
const map = buildComponentMap(SRC)
const item = (name: string) => map.find((i) => i.name === name)!

describe('component map (/uikit)', () => {
  it('finds where shared components are used', () => {
    expect(item('MenuSelect').uses.map((u) => u.file)).toContain('features/chat/ChatPanel.vue')
    expect(item('GlassDialog').uses.length).toBeGreaterThan(10)
    expect(item('v-roving').uses.map((u) => u.file)).toContain('components/shell/TabBar.vue')
  })
  it('does not count the reference page itself', () => {
    expect(map.every((i) => i.uses.every((u) => !u.file.startsWith('features/uikit/')))).toBe(true)
  })
})

describe('the app uses its own form elements (CLAUDE.md, non-negotiable)', () => {
  const vue: [string, string][] = []
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (f.endsWith('.vue')) vue.push([p.slice(SRC.length + 1), readFileSync(p, 'utf8')])
    }
  }
  walk(SRC)
  const tpl = (s: string) => s.slice(s.indexOf('<template'), s.lastIndexOf('</template>'))
  it('no browser <select>', () => {
    expect(vue.filter(([, s]) => /<select[\s>]/.test(tpl(s))).map(([f]) => f)).toEqual([])
  })
  it('no native checkbox or radio', () => {
    // markdown task-list checkboxes are created in code for note content, not as form elements
    expect(vue.filter(([, s]) => /<input[^>]*type="(checkbox|radio)"/.test(tpl(s))).map(([f]) => f)).toEqual([])
  })
  it('no window.prompt / window.confirm', () => {
    expect(vue.filter(([, s]) => /window\.(prompt|confirm)\(/.test(s)).map(([f]) => f)).toEqual([])
  })
})
