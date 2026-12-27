// @vitest-environment node
/**
 * The Studio contract is a copy of one Aureon commit (openapi-studio.pin.json). Changing the copy
 * without the pin, or either without the generated types, fails the build. How to take a newer
 * contract: docs/studio-api.md.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript'

const API = join(process.cwd(), 'src/api')
const contract = readFileSync(join(API, 'openapi-studio.json'))
const pin = JSON.parse(readFileSync(join(API, 'openapi-studio.pin.json'), 'utf8')) as { commit: string; sha256: string }

describe('the pinned Studio contract', () => {
  it('is the file the pin names', () => {
    expect(pin.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(createHash('sha256').update(contract).digest('hex')).toBe(pin.sha256)
  })
  it('is what studio.d.ts was generated from', async () => {
    const types = COMMENT_HEADER + astToString(await openapiTS(contract.toString('utf8')))
    expect(readFileSync(join(API, 'studio.d.ts'), 'utf8')).toBe(types)
  }, 30_000)
  it('holds every route this app calls', () => {
    const routes = JSON.parse(contract.toString('utf8')).paths as Record<string, Record<string, unknown>>
    const service = readFileSync(join(process.cwd(), 'src/services/studio.ts'), 'utf8')
    const base = '/api/v1/studio'
    const used = [...service.matchAll(/http\.(GET|POST|PUT|DELETE)\('([^']+)'/g)].map((m) => [m[1].toLowerCase(), m[2]])
    expect(used.length).toBeGreaterThan(15)
    expect(used.filter(([m, p]) => !p.startsWith(base) || !routes[p]?.[m])).toEqual([])
  })
})
