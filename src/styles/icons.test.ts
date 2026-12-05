import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(__dirname, '../..')
const pub = (f: string) => resolve(root, 'public', f.replace(/^\//, ''))
/** width/height from a PNG header */
const pngSize = (f: string) => {
  const b = readFileSync(pub(f))
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

describe('app icons', () => {
  const html = readFileSync(resolve(root, 'index.html'), 'utf8')
  const manifest = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8')) as { icons: { src: string; sizes: string; type: string; purpose?: string }[] }

  it('every icon the page links to exists', () => {
    const hrefs = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g)].map((m) => m[1])
    expect(hrefs).toEqual(expect.arrayContaining(['/favicon.ico', '/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png', '/manifest.webmanifest']))
    hrefs.forEach((h) => expect(existsSync(pub(h)), h).toBe(true))
  })

  it('PNG icons are the size they claim', () => {
    expect(pngSize('apple-touch-icon.png')).toEqual([180, 180])
    expect(pngSize('favicon-32.png')).toEqual([32, 32])
    for (const i of manifest.icons.filter((x) => x.type === 'image/png')) {
      const [w, h] = i.sizes.split('x').map(Number)
      expect(pngSize(i.src), i.src).toEqual([w, h])
    }
  })

  it('installable: 192 and 512 "any" icons plus a separate maskable one', () => {
    const any = manifest.icons.filter((i) => (i.purpose ?? 'any').split(' ').includes('any')).map((i) => i.sizes)
    expect(any).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512')).toBe(true)
    // one file must not be both: Chrome shows maskable icons cropped everywhere else
    expect(manifest.icons.some((i) => /any/.test(i.purpose ?? '') && /maskable/.test(i.purpose ?? ''))).toBe(false)
  })

  it('favicon.ico holds 16, 32 and 48 px images', () => {
    const b = readFileSync(pub('favicon.ico'))
    expect(b.readUInt16LE(2)).toBe(1) // icon
    const n = b.readUInt16LE(4)
    const sizes = Array.from({ length: n }, (_, k) => b[6 + k * 16] || 256).sort((a, c) => a - c)
    expect(sizes).toEqual([16, 32, 48])
  })
})
