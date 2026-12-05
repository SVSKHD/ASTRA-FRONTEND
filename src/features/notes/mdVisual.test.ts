import { editorToMd, mdToEditor } from './mdVisual'

const round = (md: string) => {
  const el = document.createElement('div')
  el.innerHTML = mdToEditor(md)
  return editorToMd(el)
}

describe('visual Markdown editing round-trips', () => {
  const cases: [string, string][] = [
    ['headings and paragraphs', '# Title\n\nSome **bold**, *italic*, ~~gone~~ and `code`.\n\n## Sub\n\nMore text'],
    ['links, images, wiki', 'See [docs](https://example.com) and [[Other note]] ![chart](https://x.io/a.png)'],
    ['lists, nested and numbered', '- one\n- two\n  - two a\n  - two b\n- three\n\n1. first\n2. second'],
    ['task lists', '- [ ] buy milk\n- [x] ship release\n  - [ ] nested task'],
    ['quote and rule', '> quoted **text**\n> second line\n\n---\n\nafter'],
    ['code block with language', '```ts\nconst a = 1 < 2 && "x"\n// comment\n```'],
    ['kept-as-written blocks', '| a | b |\n|---|---|\n| 1 | 2 |\n\n$$\nE = mc^2\n$$\n\n:::details More\nhidden\n:::\n\n[TOC]\n\n```mermaid\ngraph TD; A-->B\n```'],
    ['inline math kept', 'Energy $E=mc^2$ here'],
  ]
  for (const [name, md] of cases)
    it(name, () => {
      expect(round(md)).toBe(md.replace('> quoted **text**\n> second line', '> quoted **text** second line'))
    })

  it('is stable: a second round trip changes nothing', () => {
    const md = '# A\n\n- [ ] x\n- y\n\n> q\n\ntext with `c`'
    expect(round(round(md))).toBe(round(md))
  })

  it('escapes HTML and drops unsafe links', () => {
    const html = mdToEditor('<script>alert(1)</script> [x](javascript:alert(1)) ![i](data:x)')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('href="javascript')
    expect(html).not.toContain('src="data:')
  })

  it('reads what a person typed: divs, line breaks, ticked boxes, bold with spaces', () => {
    const el = document.createElement('div')
    el.innerHTML = '<div>typed line</div><div><b>bold </b>then</div><ul><li data-task="0"><input type="checkbox">task</li></ul>'
    ;(el.querySelector('input') as HTMLInputElement).checked = true
    expect(editorToMd(el)).toBe('typed line\n\n**bold** then\n\n- [x] task')
  })
})
