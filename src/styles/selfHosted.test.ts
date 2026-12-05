/** Production's policy is font-src 'self'; style-src 'self': nothing may load from another host. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('self-hosted assets', () => {
  it('index.html and the stylesheets load nothing from third-party hosts', () => {
    for (const f of ['index.html', 'src/styles/main.css', 'src/styles/fonts.css']) {
      const s = readFileSync(resolve(__dirname, '../..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(s, f).not.toMatch(/https?:\/\//)
    }
  })
  it('declares the icon font the design uses', () => {
    const css = readFileSync(resolve(__dirname, 'fonts.css'), 'utf8')
    expect(css).toMatch(/font-family: 'Material Symbols Rounded'/)
  })
})
