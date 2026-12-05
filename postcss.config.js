import postcss from 'postcss'

/**
 * Hover only where hover exists: wrap every rule that uses :hover in
 * `@media (hover: hover)`, so touchscreens never get stuck hover states.
 * Selector lists are split, so `.a:hover, .a:focus-visible` keeps its focus style on touch.
 */
const hoverOnly = () => ({
  postcssPlugin: 'hover-only',
  Rule(rule) {
    if (!rule.selector.includes(':hover') || rule.__hoverDone) return
    for (let p = rule.parent; p; p = p.parent) if (p.type === 'atrule' && /hover\s*:\s*hover/.test(p.params)) return
    const sels = rule.selectors
    const hov = sels.filter((s) => s.includes(':hover'))
    const rest = sels.filter((s) => !s.includes(':hover'))
    const wrapped = rule.clone({ selectors: hov })
    wrapped.__hoverDone = true
    const media = postcss.atRule({ name: 'media', params: '(hover: hover)' })
    media.append(wrapped)
    if (rest.length) {
      rule.selectors = rest
      rule.after(media)
    } else rule.replaceWith(media)
  },
})
hoverOnly.postcss = true

export default { plugins: [(await import('tailwindcss')).default, hoverOnly(), (await import('autoprefixer')).default] }
