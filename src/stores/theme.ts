import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DEFAULT_THEME, type ThemeSettings } from '@/theme/themes'
import { bubbleTint, cosmosConfig, effectiveTheme, themeTokens } from '@/theme/engine'
import { useUi } from './ui'

const KEY = 'pw-theme-v3'

export const useTheme = defineStore('theme', () => {
  const ui = useUi()
  let saved: Partial<ThemeSettings> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    saved = null
  }
  const theme = ref<ThemeSettings>({ ...DEFAULT_THEME, ...(saved || {}) })

  const effective = computed(() => effectiveTheme(theme.value, ui.now))
  const dark = computed(() => effective.value.p.dark)
  /** CSS custom properties for the app frame. */
  const tokens = computed(() => themeTokens(theme.value, effective.value))
  const cosmos = computed(() => cosmosConfig(theme.value, effective.value, ui.prefersReducedMotion))

  /**
   * The page behind the app follows the theme: Safari paints the status-bar strip, the toolbar
   * tint and overscroll from the page background and theme-color, which were a fixed white / navy.
   */
  if (typeof document !== 'undefined')
    watch(
      () => [effective.value.p.bg, effective.value.p.dark] as const,
      ([bg, isDark]) => {
        const root = document.documentElement
        root.style.backgroundColor = bg
        root.style.colorScheme = isDark ? 'dark' : 'light'
        if (document.body) document.body.style.backgroundColor = bg
        let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
        if (!meta) {
          meta = document.createElement('meta')
          meta.name = 'theme-color'
          document.head.appendChild(meta)
        }
        meta.content = bg
      },
      { immediate: true },
    )
  const tint = computed(() => bubbleTint(effective.value))
  /** 0 when motion is off (reduce / battery saver), otherwise the motion multiplier. */
  const motion = computed(() => (theme.value.reduce || theme.value.battery ? 0 : theme.value.motion))
  /** Should decorative animation (mascot, background) be static? */
  const still = computed(() => !!(theme.value.reduce || theme.value.motion === 0 || ui.prefersReducedMotion))

  /** Animated aurora layers for aurora themes without a cosmic canvas. */
  const aurora = computed(() => {
    if (cosmos.value) return null
    const th = theme.value
    const cols = th.grad || effective.value.p.aur
    if (!cols || !th.animBg || th.reduce || th.battery || th.motion === 0 || ui.prefersReducedMotion) return null
    return {
      a: {
        position: 'absolute', inset: '-25%',
        backgroundImage: `linear-gradient(${th.angle}deg, ${cols[0]}, ${cols[1]}, ${cols[2]}, ${cols[0]})`,
        backgroundSize: '300% 300%', animation: `auroraFlow ${Math.round(40 / th.speed)}s ease-in-out infinite alternate`,
        opacity: effective.value.p.dark ? 0.45 : 0.5, pointerEvents: 'none',
      },
      b: {
        position: 'absolute', inset: '-15%',
        backgroundImage: `radial-gradient(60% 50% at 18% 8%, ${cols[0]}, transparent 70%), radial-gradient(50% 45% at 88% 28%, ${cols[1]}, transparent 70%), radial-gradient(65% 55% at 50% 105%, ${cols[2]}, transparent 72%)`,
        animation: `auroraDrift ${Math.round(60 / th.speed)}s ease-in-out infinite alternate`, pointerEvents: 'none',
      },
    } as const
  })

  function patch(p: Partial<ThemeSettings>) {
    theme.value = { ...theme.value, ...p }
  }
  function reset() {
    theme.value = { ...DEFAULT_THEME, presets: theme.value.presets }
  }

  watch(
    theme,
    (v) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(v))
      } catch {
        /* storage blocked */
      }
    },
    { deep: true },
  )

  return { theme, effective, dark, tokens, cosmos, tint, motion, still, aurora, patch, reset }
})
