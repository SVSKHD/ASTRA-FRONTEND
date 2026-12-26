/** Phase 2 contract files must not carry sample ids: every id comes from an Aureon response. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '../../..')
const FILES = [
  'src/services/plugins.ts',
  'src/services/workflows.ts',
  'src/services/observatory.ts',
  'src/services/__tests__/phase2.contract.test.ts',
  'src/features/observatory/contracts.ts',
  'src/features/observatory/contracts.test.ts',
  'src/features/observatory/noHardcodedIds.test.ts',
  'src/features/observatory/store.ts',
  'src/features/observatory/__tests__/fixtures.ts',
  'src/features/observatory/__tests__/services.test.ts',
  'src/features/observatory/__tests__/components.test.ts',
  'src/features/observatory/__tests__/store.test.ts',
]
// a UUID in any of its common spellings (hyphenated or 32 hex digits)
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i

describe('no hardcoded ids', () => {
  it.each(FILES)('%s has no uuid-like literal', (f) => {
    expect(readFileSync(resolve(ROOT, f), 'utf8')).not.toMatch(UUID)
  })
  it('the pattern catches a generated one', () => {
    const id = crypto.randomUUID()
    expect(id).toMatch(UUID)
    expect(id.replaceAll('-', '')).toMatch(UUID)
  })
})
