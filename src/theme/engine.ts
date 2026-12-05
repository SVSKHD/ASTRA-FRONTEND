import {
  BASE, BUBBLE_TINT, DEFAULT_THEME, FONTS, THEMES, WALLS, auroraWall,
  type BubbleTint, type CosmicPalette, type CosmosSettings, type ResolvedPreset, type ThemeSettings,
} from './themes'

export interface EffectiveTheme {
  id: string
  p: ResolvedPreset
  /** glass alpha, blur px, border strength, radius px after user overrides */
  a: number
  blur: number
  b: number
  r: number
}

/** Resolve the active preset (auto day/night switches at 7pm/7am) and user overrides. */
export function effectiveTheme(th: ThemeSettings, now = Date.now()): EffectiveTheme {
  let id = th.id
  if (th.auto) {
    const h = new Date(now).getHours()
    id = h >= 19 || h < 7 ? th.night : th.day
  }
  const p = { ...BASE, ...(THEMES[id] || THEMES.glass) } as ResolvedPreset
  return { id, p, a: th.alpha ?? p.a, blur: th.blur ?? p.blur, b: th.border ?? p.b, r: th.radius ?? p.r }
}

const w = (x: number) => Math.max(0, Math.min(1, x)).toFixed(3)

/**
 * All design tokens for a theme. These are written as CSS custom properties on
 * the app frame; Tailwind's colours/radii/shadows point at them.
 * Shadows are centralised here (--hl, --elev, --sh-sm, --shadow) so every theme
 * gets the same light, flat treatment with selective glass depth.
 */
export function themeTokens(th: ThemeSettings, E: EffectiveTheme): Record<string, string> {
  const { p, b, r } = E
  const d = p.dark
  /*
   * Clear Liquid Glass: translucent themes get a clearer, less frosted material — lower
   * fill, lighter blur, more saturation — so the background reads through. Themes that are
   * solid by design (Light, AMOLED, Minimal: alpha ≥ .9) keep their fill. A user override
   * (Theme designer → transparency / blur) always wins.
   */
  const translucent = p.a < 0.9
  const a = th.alpha != null || !translucent ? E.a : +(E.a * (d ? 0.62 : 0.72)).toFixed(3)
  const blur = th.battery ? 0 : th.blur != null || !translucent ? E.blur : Math.round(E.blur * 0.62)
  const acc = th.accent != null ? `oklch(${d ? 0.75 : 0.6} .17 ${th.accent})` : p.acc
  const cols = th.grad || p.aur
  const wall = th.wall === 'theme' ? (cols ? auroraWall(cols) : p.wall || 'none') : th.wall === 'none' ? 'none' : WALLS[th.wall](d)
  const v: Record<string, string> = {
    '--bg': p.bg,
    '--wall': wall,
    '--glass': `rgba(${p.g},${a})`,
    // dialogs and menus stay clearly legible over content
    '--glass-strong': `rgba(${p.g},${translucent && th.alpha == null ? Math.max(0.74, Math.min(1, a + 0.4)) : Math.max(0.86, Math.min(1, a + 0.32))})`,
    '--line': `rgba(${p.l},${(b * p.lm * 0.55).toFixed(3)})`,
    '--text': `rgb(${p.t})`,
    '--text2': `rgba(${p.t},.66)`,
    '--text3': `rgba(${p.t},.46)`,
    '--sep': `rgba(${p.t},.09)`,
    '--hover': `rgba(${p.t},.055)`,
    '--fill': `rgba(${p.t},.07)`,
    '--accent': acc,
    '--accent-soft': `color-mix(in oklch, ${acc} 17%, transparent)`,
    '--on-accent': th.accent != null ? (d ? '#0b0b0f' : '#fff') : p.on,
    '--blur': blur + 'px',
    '--r': r + 'px',
    '--r2': Math.round(r * 0.66) + 'px',
    '--r3': Math.max(6, Math.round(r * 0.42)) + 'px',
    '--font': FONTS[th.font] || FONTS.system,
    '--fs': th.fs + 'px',
    '--iw': String(th.iw),
    '--ifill': th.fill ? '1' : '0',
    '--scrim': d ? 'rgba(0,0,0,.5)' : 'rgba(20,24,32,.2)',
    '--shadow': d ? '0 12px 36px rgba(0,0,0,.3)' : '0 12px 36px rgba(30,40,60,.1)',
    '--ok': `oklch(${d ? 0.75 : 0.62} .15 150)`,
    '--warn': `oklch(${d ? 0.8 : 0.7} .14 70)`,
    '--bad': `oklch(${d ? 0.7 : 0.6} .2 25)`,
    '--dur': 0.3 * th.motion + 's',
    'color-scheme': d ? 'dark' : 'light',
  }
  const rf = th.refl ?? 1
  const el = th.elev ?? 1
  const fc = th.fgc || 0
  if (th.hiContrast || fc) {
    const k = th.hiContrast ? 1 : fc
    v['--text2'] = `rgba(${p.t},${(0.66 + 0.26 * k).toFixed(2)})`
    v['--text3'] = `rgba(${p.t},${(0.46 + 0.3 * k).toFixed(2)})`
    const ga = Math.min(1, E.a + (th.hiContrast ? 0.38 : 0.25 * k))
    v['--glass'] = `rgba(${p.g},${ga})`
    v['--glass-strong'] = `rgba(${p.g},${Math.min(1, ga + 0.3)})`
  }
  v['--hl'] = `inset 0 1px 0 rgba(255,255,255,${w((d ? 0.09 : 0.6) * rf)})`
  // Optical edge: a bright top lip, a faint full rim and a soft lower return, like light
  // caught in the thickness of a glass pane. Scaled by the theme's reflection setting.
  v['--edge'] = [
    `inset 0 1px 0 rgba(255,255,255,${w((d ? 0.2 : 0.75) * rf)})`,
    `inset 0 0 0 1px rgba(255,255,255,${w((d ? 0.07 : 0.28) * rf)})`,
    `inset 0 -1px 0 rgba(255,255,255,${w((d ? 0.05 : 0.18) * rf)})`,
  ].join(', ')
  // Specular highlight: light pooled in the upper-left, fading fast (no gradient wash).
  v['--spec'] =
    rf > 0
      ? `radial-gradient(130% 90% at 0% 0%, rgba(255,255,255,${w((d ? 0.1 : 0.32) * rf)}) 0%, rgba(255,255,255,0) 42%)`
      : 'none'
  // Backdrop treatment: saturation lifts colour through the glass; dark themes get a touch of light.
  v['--glass-filter'] = `blur(${blur}px) saturate(${d ? 1.9 : 1.6}) brightness(${d ? 1.06 : 1.02})`
  // Pressed-state lift for the touch system (edge brightens a little).
  v['--press-edge'] = `inset 0 0 0 1px rgba(255,255,255,${w((d ? 0.22 : 0.55) * rf)})`
  v['--sheen'] =
    rf > 0
      ? `linear-gradient(165deg, rgba(255,255,255,${w((d ? 0.06 : 0.32) * rf)}) 0%, rgba(255,255,255,0) 34%, rgba(255,255,255,0) 72%, rgba(255,255,255,${w((d ? 0.02 : 0.12) * rf)}) 100%)`
      : 'none'
  v['--elev'] = el > 0 ? `0 ${(4 * el).toFixed(1)}px ${(16 * el).toFixed(1)}px rgba(${d ? '0,0,0' : '40,50,90'},${d ? 0.2 : 0.07})` : '0 0 0 transparent'
  v['--sh-sm'] = d ? '0 1px 2px rgba(0,0,0,.22)' : '0 1px 2px rgba(30,40,60,.1)'
  v['--amb'] = `color-mix(in oklch, ${v['--accent']} ${Math.round(18 * rf)}%, transparent)`
  if (th.lowPerf && !th.battery) {
    v['--blur'] = Math.min(parseFloat(v['--blur']) || 0, 10) + 'px'
    v['--glass-filter'] = `blur(${v['--blur']}) saturate(1.4)`
  }
  if (th.battery) v['--glass-filter'] = 'none'
  return v
}

export interface CosmosConfig extends CosmosSettings {
  pal: CosmicPalette & { dark: boolean; bub: BubbleTint }
  /** no animation (reduced motion, battery saver, static background) */
  still: boolean
  low: boolean
  /** change keys: sig re-seeds particles, sig2 repaints the background */
  sig: string
  sig2: string
}

/** Animated space background config, or null when the theme has none. */
export function cosmosConfig(th: ThemeSettings, E: EffectiveTheme, prefersReducedMotion: boolean): CosmosConfig | null {
  const p = E.p
  const c = { ...DEFAULT_THEME.cos, ...(th.cos || {}) }
  const on = c.on == null ? !!p.cos : c.on
  if (!on) return null
  const dk = p.dark
  const base: CosmicPalette = p.cos || {
    sky: [p.bg, p.bg, p.bg],
    neb: p.aur || (dk ? ['#4f63ff', '#9a4dff', '#22c3c9'] : ['#a9c8ff', '#ffc8e6', '#c9b8ff']),
    aur: p.aur || (dk ? ['#5f7dff', '#c46bff', '#2ee6a6'] : ['#b8d4ff', '#f2c9ef', '#cfe8ff']),
    star: dk ? '#e8ecff' : '#7f8cb8',
    glow: dk ? '#7f95ff' : '#d6e2ff',
  }
  const pal = { ...base, dark: dk, neb: th.grad || base.neb, bub: base.bub || BUBBLE_TINT }
  const still = !!(th.reduce || th.battery || th.motion === 0 || th.bgStatic || prefersReducedMotion)
  return {
    ...c,
    pal,
    still,
    low: !!(th.lowPerf || th.battery),
    sig: [c.stars, c.density, c.size, c.particles, c.bubbles, th.lowPerf, th.battery].join('|'),
    sig2: JSON.stringify(pal) + '|' + c.nebula + '|' + c.glow,
  }
}

export const bubbleTint = (E: EffectiveTheme): BubbleTint => E.p.cos?.bub || BUBBLE_TINT
