/**
 * The runtime workspace must not carry sample ids or demo data: every workflow, run, step and
 * approval id comes from an Aureon response. Test fixtures generate their ids at run time.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT = resolve(__dirname, '../../../..')
const FEATURE = resolve(ROOT, 'src/features/runtime')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const FILES = [...walk(FEATURE), resolve(ROOT, 'src/services/runtime.ts'), resolve(ROOT, 'src/services/runtime.types.ts'), resolve(ROOT, 'src/services/__tests__/runtime.test.ts')]
  .filter((f) => /\.(ts|vue)$/.test(f))
  .map((f) => relative(ROOT, f))
const SOURCES = FILES.filter((f) => !f.includes('__tests__') && !f.endsWith('.test.ts'))

// a UUID in any of its common spellings (hyphenated or 32 hex digits)
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i
const read = (f: string) => readFileSync(resolve(ROOT, f), 'utf8')

describe('runtime workspace: no hardcoded ids or sample data', () => {
  it('covers the feature, its services and its tests', () => {
    expect(FILES).toEqual(expect.arrayContaining(['src/services/runtime.ts', 'src/features/runtime/store.ts', 'src/features/runtime/RunDetail.vue']))
    expect(SOURCES.length).toBeGreaterThan(5)
  })
  it.each(FILES)('%s has no uuid-like literal', (f) => {
    expect(read(f)).not.toMatch(UUID)
  })
  it.each(SOURCES)('%s imports no fixtures, seeds or mock data', (f) => {
    const src = read(f)
    expect(src).not.toMatch(/from ['"][^'"]*(fixtures|seed|mock[A-Za-z]*|sample[A-Za-z]*)['"]/i)
    expect(src).not.toMatch(/\b(sampleRuns?|demoRuns?|fakeRuns?|placeholderHealth)\b/i)
  })
  it.each(SOURCES)('%s builds no run or step objects of its own (only Aureon answers fill the state)', (f) => {
    // a literal `status: 'succeeded'` etc. outside type/vocabulary code would be invented data
    expect(read(f)).not.toMatch(/\bstatus:\s*['"](queued|running|succeeded|failed|cancelled|pending|skipped|uncertain)['"]/)
  })
  it('the pattern catches a generated one', () => {
    const id = crypto.randomUUID()
    expect(id).toMatch(UUID)
    expect(id.replaceAll('-', '')).toMatch(UUID)
  })
})
