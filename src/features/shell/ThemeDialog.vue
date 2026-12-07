<script setup lang="ts">
/**
 * Theme designer. On desktop it is a side panel on the right with a transparent
 * scrim so the workspace behind shows every change live; on phones it is a sheet.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SheetGrip from '@/components/ui/SheetGrip.vue'
import { useSheetDrag } from '@/interaction/sheetDrag'
import { BASE, DEFAULT_THEME, THEMES, WALLS, auroraWall, type CosmosSettings, type FontId, type ThemeSettings } from '@/theme/themes'
import { uid } from '@/lib/util'
import ThemeSlider from './ThemeSlider.vue'
import ThemeSwitch from './ThemeSwitch.vue'

const ui = useUi()
const theme = useTheme()
const th = computed(() => theme.theme)
const E = computed(() => theme.effective)
const set = (p: Partial<ThemeSettings>) => theme.patch(p)

/* ---------- presets ---------- */
interface PresetCard {
  key: string
  name: string
  bg: string
  glass: string
  line: string
  acc: string
  txt: string
  ring: string
  pick: () => void
}
const resetOverrides = { auto: false, alpha: null, blur: null, border: null, radius: null }
const presets = computed(() => {
  const t = th.value
  const all = Object.entries(THEMES).map(([id, p0]) => {
    const p = { ...BASE, ...p0 }
    const active = id === t.id && !t.auto
    const card: PresetCard = {
      key: id,
      name: p.name,
      bg: (p.aur ? auroraWall(p.aur) + ', ' : !p.wall || p.wall === 'none' ? '' : p.wall + ', ') + p.bg,
      glass: `rgba(${p.g},${Math.min(1, p.a + 0.2)})`,
      line: `rgba(${p.l},${p.b * p.lm})`,
      acc: p.acc,
      txt: `rgb(${p.t})`,
      ring: active ? '0 0 0 2px var(--accent)' : '0 0 0 1px var(--sep)',
      pick: () =>
        set(
          p0.cos
            ? { id, ...resetOverrides, cos: { ...DEFAULT_THEME.cos, ...(t.cos || {}), on: null } }
            : { id, ...resetOverrides },
        ),
    }
    return { card, aur: !!p0.aur, cos: !!p0.cos }
  })
  return [
    { key: 'base', label: 'Base themes', items: all.filter((x) => !x.aur && !x.cos).map((x) => x.card) },
    { key: 'aur', label: 'Aurora and gradient · animated', items: all.filter((x) => x.aur).map((x) => x.card) },
    { key: 'cos', label: 'Cosmic · live universe', items: all.filter((x) => x.cos).map((x) => x.card) },
  ]
})

/* ---------- universe ---------- */
type FxKey = 'universe' | 'stars' | 'nebula' | 'aurora' | 'bubbles'
const FX: Record<FxKey, Partial<CosmosSettings>> = {
  universe: { stars: true, nebula: 1, aurora: 1, particles: 1, bubbles: 1, shoot: 1 },
  stars: { stars: true, nebula: 0.25, aurora: 0, particles: 0.4, bubbles: 0, shoot: 1.4 },
  nebula: { stars: true, nebula: 1.4, aurora: 0, particles: 0.6, bubbles: 0.3, shoot: 0.4 },
  aurora: { stars: true, nebula: 0.5, aurora: 1.5, particles: 0.5, bubbles: 0.3, shoot: 0.4 },
  bubbles: { stars: false, nebula: 0.6, aurora: 0.3, particles: 1.4, bubbles: 2, shoot: 0 },
}
const FX_L: [FxKey, string][] = [['universe', 'Full universe'], ['stars', 'Star field'], ['nebula', 'Nebula'], ['aurora', 'Aurora waves'], ['bubbles', 'Floating bubbles']]
const cos = computed<CosmosSettings>(() => ({ ...DEFAULT_THEME.cos, ...(th.value.cos || {}) }))
const cosOn = computed(() => (cos.value.on == null ? !!E.value.p.cos : cos.value.on))
const setCos = (p: Partial<CosmosSettings>) => set({ cos: { ...cos.value, ...p } })
const cosNote = computed(() => {
  const t = th.value
  const still = t.reduce || t.battery || t.bgStatic || t.motion === 0 || ui.prefersReducedMotion
  return cosOn.value ? (still ? 'Showing a still frame' : 'Shared by all four tabs · pauses when hidden') : 'Off · using the static wallpaper'
})
const fxCur = computed(() => (Object.keys(FX) as FxKey[]).find((k) => Object.entries(FX[k]).every(([a, v]) => cos.value[a as keyof CosmosSettings] === v)))
type NumCos = Exclude<keyof CosmosSettings, 'on' | 'stars'>
const xf = (v: number) => (+v).toFixed(1) + '×'
const pct = (v: number) => Math.round(v * 100) + '%'
const COS_SL: [NumCos, string, string, number, number, number, (v: number) => string][] = [
  ['density', 'grain', 'Star density', 0.2, 2.5, 0.1, xf],
  ['size', 'radio_button_checked', 'Star size', 0.5, 2, 0.1, xf],
  ['twinkle', 'flare', 'Twinkle', 0, 1.5, 0.1, pct],
  ['nebula', 'blur_on', 'Nebula', 0, 1.5, 0.05, pct],
  ['aurora', 'waves', 'Aurora', 0, 1.5, 0.05, pct],
  ['particles', 'scatter_plot', 'Particles', 0, 2, 0.1, pct],
  ['bubbles', 'bubble_chart', 'Floating bubbles', 0, 2, 0.1, pct],
  ['shoot', 'north_east', 'Shooting stars', 0, 3, 0.1, (v) => (v === 0 ? 'Off' : xf(v))],
  ['speed', 'slow_motion_video', 'Universe speed', 0, 3, 0.1, xf],
  ['parallax', '3d_rotation', 'Parallax depth', 0, 2, 0.1, xf],
  ['glow', 'light_mode', 'Ambient glow', 0, 1.5, 0.05, pct],
  ['bright', 'brightness_6', 'Background brightness', 0.5, 1.4, 0.05, pct],
]

/* ---------- sliders ---------- */
interface Sl {
  key: string
  icon: string
  label: string
  min: number
  max: number
  step: number
  value: number
  disp: string
  set: (v: number) => void
}
const glassSl = computed<Sl[]>(() => {
  const t = th.value
  const refl = t.refl ?? 1
  const elev = t.elev ?? 1
  const fgc = t.fgc || 0
  return [
    { key: 'refl', icon: 'gradient', label: 'Reflection intensity', min: 0, max: 2, step: 0.1, value: refl, disp: pct(refl), set: (v) => set({ refl: v }) },
    { key: 'elev', icon: 'layers', label: '3D elevation', min: 0, max: 2, step: 0.1, value: elev, disp: pct(elev), set: (v) => set({ elev: v }) },
    { key: 'fgc', icon: 'contrast', label: 'Foreground contrast', min: 0, max: 1, step: 0.05, value: fgc, disp: pct(fgc), set: (v) => set({ fgc: v }) },
  ]
})
const sliders = computed<Sl[]>(() => {
  const e = E.value
  const t = th.value
  const m = t.motion
  return [
    { key: 'a', icon: 'opacity', label: 'Glass transparency', min: 0.2, max: 1, step: 0.01, value: e.a, disp: Math.round((1 - e.a) * 100) + '%', set: (v) => set({ alpha: v }) },
    { key: 'b', icon: 'blur_on', label: 'Background blur', min: 0, max: 40, step: 1, value: e.blur, disp: e.blur + 'px', set: (v) => set({ blur: v }) },
    { key: 'o', icon: 'border_style', label: 'Border opacity', min: 0, max: 1, step: 0.05, value: e.b, disp: Math.round(e.b * 100) + '%', set: (v) => set({ border: v }) },
    { key: 'r', icon: 'rounded_corner', label: 'Corner radius', min: 6, max: 30, step: 1, value: e.r, disp: e.r + 'px', set: (v) => set({ radius: v }) },
    { key: 'f', icon: 'format_size', label: 'Font size', min: 13, max: 18, step: 1, value: t.fs, disp: t.fs + 'px', set: (v) => set({ fs: v }) },
    { key: 'm', icon: 'animation', label: 'Animation intensity', min: 0, max: 1.6, step: 0.1, value: m, disp: m === 0 ? 'Off' : m < 0.7 ? 'Subtle' : m < 1.3 ? 'Normal' : 'Lively', set: (v) => set({ motion: v }) },
  ]
})
const sl2 = computed<Sl[]>(() => {
  const t = th.value
  return [
    { key: 'ang', icon: 'rotate_right', label: 'Gradient direction', min: 0, max: 360, step: 5, value: t.angle, disp: t.angle + '°', set: (v) => set({ angle: v }) },
    { key: 'spd', icon: 'speed', label: 'Background speed', min: 0.25, max: 3, step: 0.25, value: t.speed, disp: t.speed + '×', set: (v) => set({ speed: v }) },
    { key: 'bub', icon: 'cloud', label: 'Bubbles animation', min: 0, max: 1.6, step: 0.1, value: t.bub, disp: t.bub === 0 ? 'Still' : t.bub < 0.7 ? 'Calm' : t.bub < 1.3 ? 'Normal' : 'Lively', set: (v) => set({ bub: v }) },
  ]
})

/* ---------- accent / wallpaper / gradient ---------- */
const accs = computed(() => {
  const dk = E.value.p.dark
  return ([null, 255, 280, 340, 40, 150, 195] as (number | null)[]).map((h) => ({
    key: String(h),
    c: h == null ? E.value.p.acc : `oklch(${dk ? 0.75 : 0.6} .17 ${h})`,
    l: h == null ? 'Theme accent' : 'Accent',
    ring: th.value.accent === h ? '0 0 0 2px var(--bg), 0 0 0 4px var(--accent)' : 'none',
    pick: () => set({ accent: h }),
  }))
})
const walls = computed(() => {
  const p = E.value.p
  const dk = p.dark
  return ([['theme', 'Theme'], ['aurora', 'Aurora'], ['dusk', 'Dusk'], ['mist', 'Mist'], ['none', 'Solid']] as [ThemeSettings['wall'], string][]).map(([k, l]) => ({
    key: k,
    l,
    bg: (k === 'theme' ? (!p.wall || p.wall === 'none' ? '' : p.wall + ', ') : k === 'none' ? '' : WALLS[k](dk) + ', ') + p.bg,
    ring: th.value.wall === k ? '0 0 0 2px var(--accent)' : '0 0 0 1px var(--sep)',
    pick: () => set({ wall: k }),
  }))
})
const PAL: [string, string, string][] = [
  ['#0d6e5c', '#1f8f7a', '#5b3fa0'], ['#5a1f7a', '#2a2f8f', '#a03f84'], ['#8a2e0f', '#b8560f', '#6e1f2a'],
  ['#d9ccf2', '#f2d6ea', '#cfe0f7'], ['#f6cf98', '#f4b8a0', '#f9e2b0'], ['#cfe9f5', '#f4fbff', '#bcd8ef'],
]
const gradCols = computed<[string, string, string]>(() => th.value.grad || E.value.p.aur || ['#7aa2ff', '#8fe3cf', '#d6a6ff'])
function setStop(i: number, v: string) {
  const g = [...gradCols.value] as [string, string, string]
  g[i] = v
  set({ grad: g })
}

/* ---------- toggles ---------- */
const tg2 = computed(() => {
  const t = th.value
  return [
    { key: 'anim', icon: 'animation', label: 'Animated background', on: t.animBg, toggle: () => set({ animBg: !t.animBg }) },
    { key: 'red', icon: 'motion_photos_off', label: 'Reduced motion', on: t.reduce, toggle: () => set({ reduce: !t.reduce }) },
    { key: 'bat', icon: 'battery_saver', label: 'Battery saving · no blur or motion', on: t.battery, toggle: () => set({ battery: !t.battery }) },
    { key: 'sbg', icon: 'wallpaper', label: 'Static background', on: !!t.bgStatic, toggle: () => set({ bgStatic: !t.bgStatic }) },
    { key: 'sbub', icon: 'cloud', label: 'Static Bubbles', on: !!t.staticBub, toggle: () => set({ staticBub: !t.staticBub }) },
    { key: 'lp', icon: 'speed', label: 'Low-performance rendering', on: !!t.lowPerf, toggle: () => set({ lowPerf: !t.lowPerf }) },
    { key: 'hc', icon: 'contrast', label: 'High-contrast surfaces', on: !!t.hiContrast, toggle: () => set({ hiContrast: !t.hiContrast }) },
  ]
})

/* ---------- saved presets ---------- */
function savePreset() {
  const { presets: list, ...rest } = th.value
  const name = 'Custom ' + (list.length + 1)
  set({ presets: [...list, { id: uid('p'), name, theme: rest }] })
  ui.toast(name + ' saved', 'bookmark')
}
const applyPreset = (p: ThemeSettings['presets'][number]) => set({ ...p.theme })
const removePreset = (id: string) => set({ presets: th.value.presets.filter((x) => x.id !== id) })

/* ---------- segmented ---------- */
const FONT_OPTS: { k: FontId; l: string }[] = [{ k: 'system', l: 'System' }, { k: 'geist', l: 'Geist' }, { k: 'rounded', l: 'Rounded' }, { k: 'serif', l: 'Serif' }]
const ICON_OPTS = [{ k: false, l: 'Outline' }, { k: true, l: 'Filled' }]
const IW_OPTS = [{ k: 300, l: 'Light' }, { k: 400, l: 'Regular' }, { k: 600, l: 'Bold' }]
const segStyle = (a: boolean) => ({
  background: a ? 'var(--glass-strong)' : 'transparent',
  boxShadow: a ? 'var(--sh-sm), var(--hl)' : 'none',
  color: a ? 'var(--text)' : 'var(--text2)',
})

/* ---------- auto day / night ---------- */
const themeOpts = Object.entries(THEMES).map(([k, p]) => ({ k, l: p.name }))
const autoNote = computed(() => (th.value.auto ? 'Now showing ' + THEMES[E.value.id].name + ' · switches at 7am and 7pm' : ''))
const sel = (e: Event) => (e.target as HTMLSelectElement).value

/* ---------- chrome ---------- */
const anim = computed(() => {
  const m = theme.motion
  if (!m) return 'none'
  return ui.mobile ? `sheetIn ${0.4 * m}s cubic-bezier(.2,.9,.25,1)` : `dlgIn ${0.34 * m}s cubic-bezier(.2,.9,.25,1.25)`
})
function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) ui.closeTop()
}
const panel = ref<HTMLElement | null>(null)
const drag = useSheetDrag({ panel, enabled: () => ui.mobile, expandable: () => false, onClose: () => ui.close('theme') })
let unbind: (() => void) | undefined
onMounted(() => panel.value && (unbind = drag.bindContent(panel.value)))
onBeforeUnmount(() => unbind?.())
</script>

<template>
  <div
    class="absolute inset-0 flex"
    :style="{
      zIndex: ui.zOf('theme'),
      justifyContent: ui.mobile ? 'center' : 'flex-end',
      alignItems: ui.mobile ? 'flex-end' : 'center',
      padding: ui.mobile ? '0' : '24px',
      background: ui.mobile ? 'var(--scrim)' : 'transparent',
      animation: 'fadeIn .2s',
    }"
    @click="onBackdrop"
  >
    <div
      ref="panel"
      role="dialog"
      aria-modal="true"
      aria-label="Theme designer"
      class="glass-strong relative flex max-w-[440px] flex-col overflow-hidden"
      :style="{
        width: ui.mobile ? '100%' : 'min(600px,100%)',
        height: ui.mobile ? '94%' : 'min(720px,100%)',
        borderRadius: ui.mobile ? 'var(--r) var(--r) 0 0' : 'var(--r)',
        animation: anim,
      }"
    >
      <SheetGrip v-if="ui.mobile" :drag="drag" />
      <div data-sheet-head class="flex flex-none items-center gap-2 border-b border-sep pb-2.5 pl-[18px] pr-3 pt-3.5" :class="{ 'touch-none': ui.mobile }" v-on="ui.mobile ? drag.head : {}">
        <span class="ms text-[22px] text-accent">palette</span>
        <div class="flex flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Theme</span>
          <span class="text-[.74em] text-text3">Changes apply live everywhere</span>
        </div>
        <button aria-label="Reset theme" data-tip="Reset" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text2 hover:bg-hover" @click="theme.reset()">
          <span class="ms text-[20px]">restart_alt</span>
        </button>
        <button aria-label="Close" class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="ui.close('theme')">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>

      <ScrollArea content-class="flex flex-col gap-[18px] px-4 pb-6 pt-3.5">
        <!-- preset grids -->
        <div v-for="sec in presets" :key="sec.key" class="flex flex-col gap-2">
          <span class="text-[.78em] font-[650] text-text2">{{ sec.label }}</span>
          <div class="grid grid-cols-3 gap-2.5">
            <button v-for="p in sec.items" :key="p.key" :aria-label="p.name" class="flex cursor-pointer flex-col gap-1.5 border-0 bg-transparent p-0 text-left" @click="p.pick">
              <span class="relative flex h-[70px] flex-col justify-end overflow-hidden rounded-xl p-[7px]" :style="{ background: p.bg, boxShadow: p.ring }">
                <span class="flex h-[26px] items-center gap-[5px] rounded-lg px-1.5" :style="{ background: p.glass, border: `1px solid ${p.line}` }">
                  <span class="h-[9px] w-[9px] rounded-full" :style="{ border: `1.5px solid ${p.acc}` }" />
                  <span class="h-1 flex-1 rounded-sm opacity-50" :style="{ background: p.txt }" />
                </span>
                <span class="absolute right-[7px] top-[7px] h-3 w-3 rounded-full" :style="{ background: p.acc }" />
              </span>
              <span class="pl-0.5 text-[.76em] font-semibold">{{ p.name }}</span>
            </button>
          </div>
        </div>

        <!-- universe effects -->
        <div class="flex flex-col gap-3 rounded-r2 bg-fill p-3">
          <div class="flex items-center gap-2.5">
            <span class="ms text-[20px] text-text2">auto_awesome</span>
            <span class="flex flex-1 flex-col">
              <span class="text-[.88em] font-semibold">Universe effects</span>
              <span class="text-[.74em] text-text3">{{ cosNote }}</span>
            </span>
            <ThemeSwitch :on="cosOn" label="Universe effects" off-bg="var(--glass-strong)" @toggle="setCos({ on: !cosOn })" />
          </div>
          <template v-if="cosOn">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="[k, l] in FX_L"
                :key="k"
                class="h-[30px] cursor-pointer whitespace-nowrap rounded-[15px] border-0 px-3 text-[.78em] font-semibold"
                :style="{ background: fxCur === k ? 'var(--accent)' : 'var(--glass-strong)', color: fxCur === k ? 'var(--on-accent)' : 'var(--text)' }"
                @click="setCos(FX[k])"
              >
                {{ l }}
              </button>
            </div>
            <div class="flex items-center gap-2.5">
              <span class="ms text-[19px] text-text2">star</span>
              <span class="flex-1 text-[.84em]">Star field</span>
              <ThemeSwitch :on="cos.stars" label="Star field" off-bg="var(--glass-strong)" @toggle="setCos({ stars: !cos.stars })" />
            </div>
            <ThemeSlider
              v-for="[k, icon, label, min, max, step, disp] in COS_SL"
              :key="k"
              :icon="icon"
              :label="label"
              :min="min"
              :max="max"
              :step="step"
              :value="cos[k]"
              :disp="disp(cos[k])"
              @set="setCos({ [k]: $event })"
            />
          </template>
        </div>

        <!-- liquid glass -->
        <div class="flex flex-col gap-3">
          <span class="text-[.78em] font-[650] text-text2">Liquid Glass</span>
          <ThemeSlider v-for="s in glassSl" :key="s.key" :icon="s.icon" :label="s.label" :min="s.min" :max="s.max" :step="s.step" :value="s.value" :disp="s.disp" @set="s.set" />
        </div>

        <!-- accent -->
        <div class="flex flex-col gap-2">
          <span class="text-[.78em] font-[650] text-text2">Accent</span>
          <div class="flex flex-wrap gap-2.5">
            <button v-for="a in accs" :key="a.key" :aria-label="a.l" class="h-7 w-7 cursor-pointer rounded-full border-0" :style="{ background: a.c, boxShadow: a.ring }" @click="a.pick" />
          </div>
        </div>

        <!-- wallpaper -->
        <div class="flex flex-col gap-2">
          <span class="text-[.78em] font-[650] text-text2">Wallpaper</span>
          <div class="grid grid-cols-5 gap-2">
            <button v-for="w in walls" :key="w.key" :aria-label="w.l" class="flex cursor-pointer flex-col items-center gap-1 border-0 bg-transparent p-0" @click="w.pick">
              <span class="h-10 w-full rounded-[9px]" :style="{ background: w.bg, boxShadow: w.ring }" />
              <span class="text-[.7em] text-text2">{{ w.l }}</span>
            </button>
          </div>
        </div>

        <!-- glass sliders -->
        <div class="flex flex-col gap-3">
          <ThemeSlider v-for="s in sliders" :key="s.key" :icon="s.icon" :label="s.label" :min="s.min" :max="s.max" :step="s.step" :value="s.value" :disp="s.disp" @set="s.set" />
        </div>

        <!-- gradient colours -->
        <div class="flex flex-col gap-2">
          <div class="flex items-center">
            <span class="flex-1 text-[.78em] font-[650] text-text2">Gradient colors</span>
            <button v-if="th.grad" class="cursor-pointer border-0 bg-transparent text-[.78em] text-accent" @click="set({ grad: null })">Use theme colors</button>
          </div>
          <div class="grid grid-cols-6 gap-2">
            <button
              v-for="(p, i) in PAL"
              :key="i"
              aria-label="Gradient palette"
              class="h-[30px] cursor-pointer rounded-[9px] border-0"
              :style="{ background: `linear-gradient(135deg, ${p[0]}, ${p[1]}, ${p[2]})`, boxShadow: th.grad && th.grad.join() === p.join() ? '0 0 0 2px var(--accent)' : '0 0 0 1px var(--sep)' }"
              @click="set({ grad: p })"
            />
          </div>
          <div class="flex items-center gap-2">
            <input
              v-for="(c, i) in gradCols"
              :key="i"
              type="color"
              :value="c"
              aria-label="Gradient stop color"
              class="h-[30px] w-10 cursor-pointer rounded-lg border-0 bg-transparent p-0"
              @input="setStop(i, ($event.target as HTMLInputElement).value)"
            />
            <span class="text-[.74em] text-text3">Your own stops apply to any theme</span>
          </div>
        </div>

        <!-- background motion -->
        <div class="flex flex-col gap-3">
          <ThemeSlider v-for="s in sl2" :key="s.key" :icon="s.icon" :label="s.label" :min="s.min" :max="s.max" :step="s.step" :value="s.value" :disp="s.disp" @set="s.set" />
        </div>

        <!-- toggles -->
        <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
          <div v-for="t in tg2" :key="t.key" class="flex items-center gap-2.5 border-b border-sep px-3 py-2.5">
            <span class="ms text-[19px] text-text2">{{ t.icon }}</span>
            <span class="flex-1 text-[.86em]">{{ t.label }}</span>
            <ThemeSwitch :on="t.on" :label="t.label" @toggle="t.toggle" />
          </div>
        </div>

        <!-- saved presets -->
        <div class="flex flex-col gap-2">
          <div class="flex items-center gap-2">
            <span class="flex-1 text-[.78em] font-[650] text-text2">Saved presets</span>
            <button class="flex h-[30px] cursor-pointer items-center gap-[5px] rounded-[15px] border-0 bg-accent px-3 text-[.8em] font-semibold text-on-accent" @click="savePreset">
              <span class="ms text-[16px]">bookmark_add</span>Save current
            </button>
          </div>
          <div v-if="th.presets.length" class="flex flex-wrap gap-1.5">
            <span v-for="p in th.presets" :key="p.id" class="inline-flex h-[30px] items-center gap-0.5 rounded-[15px] bg-fill pl-3 pr-1 text-[.82em]">
              <button class="cursor-pointer border-0 bg-transparent p-0" @click="applyPreset(p)">{{ p.name }}</button>
              <button aria-label="Delete preset" class="grid h-6 w-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3" @click.stop="removePreset(p.id)">
                <span class="ms text-[15px]">close</span>
              </button>
            </span>
          </div>
        </div>

        <!-- typography -->
        <div class="flex flex-col gap-2">
          <span class="text-[.78em] font-[650] text-text2">Typography</span>
          <div class="flex rounded-[10px] bg-fill p-0.5">
            <button v-for="o in FONT_OPTS" :key="o.k" class="h-[30px] flex-1 cursor-pointer rounded-lg border-0 text-[.8em] font-[550]" :style="segStyle(th.font === o.k)" @click="set({ font: o.k })">
              {{ o.l }}
            </button>
          </div>
        </div>

        <!-- icons -->
        <div class="flex flex-col gap-2">
          <span class="text-[.78em] font-[650] text-text2">Icons</span>
          <div class="flex flex-wrap gap-2">
            <div class="flex rounded-[10px] bg-fill p-0.5">
              <button v-for="o in ICON_OPTS" :key="String(o.k)" class="h-[30px] cursor-pointer rounded-lg border-0 px-3 text-[.8em] font-[550]" :style="segStyle(th.fill === o.k)" @click="set({ fill: o.k })">
                {{ o.l }}
              </button>
            </div>
            <div class="flex rounded-[10px] bg-fill p-0.5">
              <button v-for="o in IW_OPTS" :key="o.k" class="h-[30px] cursor-pointer rounded-lg border-0 px-3 text-[.8em] font-[550]" :style="segStyle(th.iw === o.k)" @click="set({ iw: o.k })">
                {{ o.l }}
              </button>
            </div>
          </div>
        </div>

        <!-- auto day / night -->
        <div class="flex flex-col gap-2.5 rounded-r2 bg-fill p-3">
          <div class="flex items-center gap-2.5">
            <span class="ms text-[20px] text-text2">routine</span>
            <span class="flex-1 text-[.88em]">Automatic day / night</span>
            <ThemeSwitch :on="th.auto" label="Automatic day and night" @toggle="set({ auto: !th.auto })" />
          </div>
          <template v-if="th.auto">
            <div class="grid grid-cols-2 gap-2">
              <label class="flex flex-col gap-1 text-[.76em] text-text2">
                Day
                <select :value="th.day" class="h-[34px] rounded-lg border border-sep bg-glass-strong px-2" @change="set({ day: sel($event) })">
                  <option v-for="o in themeOpts" :key="o.k" :value="o.k">{{ o.l }}</option>
                </select>
              </label>
              <label class="flex flex-col gap-1 text-[.76em] text-text2">
                Night
                <select :value="th.night" class="h-[34px] rounded-lg border border-sep bg-glass-strong px-2" @change="set({ night: sel($event) })">
                  <option v-for="o in themeOpts" :key="o.k" :value="o.k">{{ o.l }}</option>
                </select>
              </label>
            </div>
            <span class="text-[.76em] text-text3">{{ autoNote }}</span>
          </template>
        </div>
      </ScrollArea>
    </div>
  </div>
</template>
