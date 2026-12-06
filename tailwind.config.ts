import type { Config } from 'tailwindcss'

/**
 * Every colour, radius, blur and shadow comes from CSS variables that the theme
 * engine (src/theme/engine.ts) writes onto the app frame. Tailwind only maps
 * utility names onto those tokens, so all themes change together.
 */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  // hover: utilities only on devices that can hover (no sticky hover on touch)
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        glass: 'var(--glass)',
        'glass-strong': 'var(--glass-strong)',
        line: 'var(--line)',
        text: 'var(--text)',
        text2: 'var(--text2)',
        text3: 'var(--text3)',
        sep: 'var(--sep)',
        hover: 'var(--hover)',
        fill: 'var(--fill)',
        accent: 'var(--accent)',
        'accent-soft': 'var(--accent-soft)',
        'on-accent': 'var(--on-accent)',
        ok: 'var(--ok)',
        warn: 'var(--warn)',
        bad: 'var(--bad)',
        scrim: 'var(--scrim)',
      },
      // r1 (not r): Tailwind's own `rounded-r` means "right side only, 4px" and would square the right corners
      borderRadius: { r1: 'var(--r)', r2: 'var(--r2)', r3: 'var(--r3)' },
      boxShadow: {
        hl: 'var(--hl)',
        elev: 'var(--hl), var(--elev)',
        sm: 'var(--sh-sm)',
        dlg: 'var(--shadow)',
      },
      fontFamily: { ui: 'var(--font)', mono: ["'Geist Mono'", 'ui-monospace', 'monospace'] },
      transitionDuration: { theme: 'var(--dur)' },
    },
  },
  plugins: [],
} satisfies Config
