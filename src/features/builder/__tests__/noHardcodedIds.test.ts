/**
 * The Agent Builder must not carry sample ids or demo data outside the clearly labelled mock
 * adapter (services/builder.mock.ts, never imported by the feature): every requirement,
 * proposal, plugin and approval id comes from an Aureon response.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT = resolve(__dirname, '../../../..')
const FEATURE = resolve(ROOT, 'src/features/builder')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const FILES = [...walk(FEATURE), resolve(ROOT, 'src/services/builder.ts'), resolve(ROOT, 'src/services/builder.types.ts'), resolve(ROOT, 'src/services/builder.mock.ts'), resolve(ROOT, 'src/services/__tests__/builder.test.ts')]
  .filter((f) => /\.(ts|vue)$/.test(f))
  .map((f) => relative(ROOT, f))
const FEATURE_SOURCES = FILES.filter((f) => f.startsWith('src/features/builder/') && !f.includes('__tests__'))
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i
const read = (f: string) => readFileSync(resolve(ROOT, f), 'utf8')

describe('agent builder: no hardcoded ids or sample data', () => {
  it('covers the feature, its services and its tests', () => {
    expect(FILES).toEqual(expect.arrayContaining(['src/services/builder.ts', 'src/features/builder/store.ts', 'src/features/builder/BuilderDialog.vue']))
    expect(FEATURE_SOURCES.length).toBeGreaterThan(8)
  })
  it.each(FILES)('%s has no uuid-like literal', (f) => {
    expect(read(f)).not.toMatch(UUID)
  })
  it.each(FEATURE_SOURCES)('%s imports no fixtures, seeds or mock data', (f) => {
    expect(read(f)).not.toMatch(/from ['"][^'"]*(fixtures|seed|mock[A-Za-z.]*|sample[A-Za-z]*)['"]/i)
  })
  it('the mock adapter is loaded on demand only, and labels what it returns', () => {
    const svc = read('src/services/builder.ts')
    expect(svc).not.toMatch(/^import .*builder\.mock/m)
    expect(svc).toMatch(/import\('\.\/builder\.mock'\)/)
    const mock = read('src/services/builder.mock.ts')
    for (const title of mock.matchAll(/\b(?:title|name): '([^']+)'/g)) expect(title[1]).toMatch(/^Mock|^[a-z_]+$/)
  })
  it('the feature never evaluates generated code', () => {
    for (const f of FEATURE_SOURCES) expect(read(f), f).not.toMatch(/\beval\(|new Function\(|<iframe|SandboxFrame/)
  })
})
