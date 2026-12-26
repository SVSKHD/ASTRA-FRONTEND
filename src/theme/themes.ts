/** Theme presets, ported from the Workspace v4 prototype. */
export interface CosmicPalette {
  sky: [string, string, string]
  neb: [string, string, string]
  aur: [string, string, string]
  star: string
  glow: string
  ring?: string
  core?: boolean
  bub?: BubbleTint
}
export interface BubbleTint {
  mid: string
  low: string
  rim: [string, string, string]
  glow: string
}
export interface ThemePreset {
  name: string
  dark: boolean
  /** page background colour */
  bg: string
  /** background-image wallpaper */
  wall?: string
  /** glass rgb triplet, glass alpha, border strength */
  g: string
  a?: number
  b?: number
  /** border rgb triplet and multiplier */
  l?: string
  lm?: number
  blur?: number
  r?: number
  /** text rgb triplet */
  t: string
  acc: string
  on?: string
  /** aurora wallpaper colours */
  aur?: [string, string, string]
  /** animated cosmic background palette */
  cos?: CosmicPalette
}
export type ResolvedPreset = Required<Pick<ThemePreset, 'a' | 'b' | 'l' | 'lm' | 'blur' | 'r' | 'on'>> & ThemePreset

export const BASE = { a: 0.55, b: 0.7, l: '255,255,255', lm: 0.14, blur: 28, r: 22, on: '#fff' }

/** Category hues used by the timeline and command palette. */
export const CATEGORY_HUE = { projects: 320, tasks: 255, notes: 75, calendar: 150, reminders: 25, agents: 295, github: 200, ai: 230, keys: 60, places: 175 } as const

/** Career timeline tracks on /profile (each also has its own icon and label, never colour alone). */
export const TRACK_HUE = { work: 250, business: 35, project: 320, research: 195, education: 155, certification: 120, skill: 285, achievement: 75, personal: 0 } as const

export const BUBBLE_TINT: BubbleTint = { mid: '#d4e3ff', low: '#e0d4fb', rim: ['#ffb8de', '#a9d2ff', '#cbb6ff'], glow: '#a9c4ff' }

export const THEMES: Record<string, ThemePreset> = {
glass:{name:'Liquid Glass',dark:false,bg:'#e8ecf2',wall:'radial-gradient(55% 45% at 12% 6%, oklch(.86 .07 250 / .9), transparent 70%), radial-gradient(45% 40% at 94% 18%, oklch(.88 .06 330 / .75), transparent 70%), radial-gradient(60% 50% at 55% 106%, oklch(.88 .06 190 / .9), transparent 70%)',g:'255,255,255',a:.5,b:.75,lm:1,t:'22,24,30',acc:'oklch(.6 .19 255)'},
light:{name:'Light',dark:false,bg:'#f4f4f1',wall:'none',g:'255,255,255',a:.94,b:.8,l:'0,0,0',lm:.1,blur:10,r:18,t:'24,24,27',acc:'oklch(.57 .18 255)'},
midnight:{name:'Midnight',dark:true,bg:'#0a0d16',wall:'radial-gradient(50% 40% at 15% 0%, oklch(.34 .09 270 / .7), transparent 70%), radial-gradient(45% 40% at 95% 100%, oklch(.32 .08 230 / .6), transparent 70%)',g:'30,35,52',t:'236,238,245',acc:'oklch(.74 .14 265)',on:'#0a0d16'},
amoled:{name:'AMOLED',dark:true,bg:'#000000',wall:'none',g:'16,16,18',a:.95,lm:.13,blur:0,r:20,t:'244,244,246',acc:'oklch(.75 .15 250)',on:'#000'},
ocean:{name:'Ocean',dark:true,bg:'#061b24',wall:'radial-gradient(60% 45% at 20% 0%, oklch(.42 .08 210 / .7), transparent 70%), radial-gradient(50% 45% at 100% 90%, oklch(.38 .07 180 / .6), transparent 70%)',g:'14,46,60',t:'226,242,246',acc:'oklch(.8 .11 200)',on:'#06202a'},
forest:{name:'Forest',dark:true,bg:'#0b1610',wall:'radial-gradient(55% 45% at 10% 5%, oklch(.38 .07 150 / .7), transparent 70%), radial-gradient(45% 40% at 95% 100%, oklch(.36 .06 110 / .5), transparent 70%)',g:'22,42,30',t:'230,240,232',acc:'oklch(.79 .13 150)',on:'#0b1610'},
sunset:{name:'Sunset',dark:false,bg:'#f6ebe3',wall:'radial-gradient(55% 45% at 10% 0%, oklch(.88 .07 50 / .9), transparent 70%), radial-gradient(50% 45% at 95% 30%, oklch(.87 .07 10 / .7), transparent 70%), radial-gradient(60% 45% at 50% 110%, oklch(.89 .06 80 / .8), transparent 70%)',g:'255,250,246',lm:1,t:'42,26,20',acc:'oklch(.62 .17 35)'},
royal:{name:'Royal',dark:true,bg:'#120d22',wall:'radial-gradient(55% 45% at 15% 0%, oklch(.36 .11 295 / .7), transparent 70%), radial-gradient(45% 40% at 100% 100%, oklch(.34 .08 330 / .5), transparent 70%)',g:'38,28,66',t:'240,236,250',acc:'oklch(.83 .12 85)',on:'#120d22'},
minimal:{name:'Minimal',dark:false,bg:'#ffffff',wall:'none',g:'255,255,255',a:1,b:1,l:'0,0,0',lm:.12,blur:0,r:12,t:'17,17,17',acc:'#111111'},
aurora:{name:'Aurora Borealis',dark:true,bg:'#04121a',aur:['#0d6e5c','#1f8f7a','#5b3fa0'],g:'10,30,40',t:'230,245,242',acc:'oklch(.82 .13 170)',on:'#04121a'},
cosmic:{name:'Cosmic Nebula',dark:true,bg:'#0c0620',aur:['#5a1f7a','#2a2f8f','#a03f84'],g:'30,20,56',t:'242,236,252',acc:'oklch(.8 .14 320)',on:'#0c0620'},
midocean:{name:'Midnight Ocean',dark:true,bg:'#020c1b',aur:['#0b3a66','#0d5a6e','#14306b'],g:'10,28,48',t:'226,238,250',acc:'oklch(.8 .11 220)',on:'#020c1b'},
solar:{name:'Solar Flare',dark:true,bg:'#140805',aur:['#8a2e0f','#b8560f','#6e1f2a'],g:'40,18,12',t:'252,238,228',acc:'oklch(.82 .14 65)',on:'#140805'},
titanium:{name:'Liquid Titanium',dark:false,bg:'#dde2e8',aur:['#c3cdd8','#eef1f5','#aab7c4'],g:'250,251,253',a:.5,lm:1,t:'26,30,36',acc:'oklch(.52 .06 250)'},
emerald:{name:'Emerald Flow',dark:true,bg:'#03140d',aur:['#0d5c3a','#127a5c','#3d6e12'],g:'10,36,26',t:'228,246,236',acc:'oklch(.8 .14 155)',on:'#03140d'},
lavender:{name:'Lavender Mist',dark:false,bg:'#efeaf7',aur:['#d9ccf2','#f2d6ea','#cfe0f7'],g:'255,252,255',a:.5,lm:1,t:'36,26,52',acc:'oklch(.55 .15 300)'},
golden:{name:'Golden Hour',dark:false,bg:'#f7ecdc',aur:['#f6cf98','#f4b8a0','#f9e2b0'],g:'255,250,242',a:.5,lm:1,t:'44,28,14',acc:'oklch(.58 .15 50)'},
violet:{name:'Electric Violet',dark:true,bg:'#0d0221',aur:['#4b16b8','#1f3fd1','#b0168f'],g:'26,10,58',t:'240,234,255',acc:'oklch(.78 .17 300)',on:'#0d0221'},
arctic:{name:'Arctic Glass',dark:false,bg:'#e8f2f7',aur:['#cfe9f5','#f4fbff','#bcd8ef'],g:'255,255,255',a:.5,lm:1,t:'20,40,52',acc:'oklch(.54 .11 220)'},
andromeda:{name:'Andromeda',dark:true,bg:'#060823',g:'22,26,66',t:'236,238,255',acc:'oklch(.78 .13 265)',on:'#060823',cos:{sky:['#04061a','#0d1240','#1d0f3a'],neb:['#ff6fae','#4f63ff','#8a4dff'],aur:['#5f7dff','#c46bff','#ff8cc6'],star:'#e6ebff',glow:'#7f95ff',bub:{mid:'#cfdcff',low:'#e6cdf6',rim:['#ff9fd0','#9fc3ff','#c8a8ff'],glow:'#9fb4ff'}}},
interstellar:{name:'Interstellar',dark:true,bg:'#03040a',g:'26,30,40',t:'232,236,244',acc:'oklch(.82 .05 250)',on:'#05070d',cos:{sky:['#010205','#05070d','#0a0f1a'],neb:['#4d6a98','#22324f','#8b98b2'],aur:['#3b5f9a','#7f9cc8','#c0cad8'],star:'#f2f5ff',glow:'#6d8cc4',bub:{mid:'#dfe5ee',low:'#c3ccd9',rim:['#cfd8e6','#8fb2e6','#e6ecf5'],glow:'#9db6dc'}}},
auroragal:{name:'Aurora Galaxy',dark:true,bg:'#03110f',g:'10,34,38',t:'228,248,242',acc:'oklch(.82 .14 170)',on:'#03110f',cos:{sky:['#020b0c','#04161a','#0c0b22'],neb:['#1fbf8f','#1a8fa0','#7a4fd0'],aur:['#2ee6a6','#22c3c9','#9a6bff'],star:'#e8fff7',glow:'#3fdcb0',bub:{mid:'#cdf3ea',low:'#d9cdf7',rim:['#5fffc8','#8fe9ff','#c3a6ff'],glow:'#5fe6c0'}}},
cviolet:{name:'Cosmic Violet',dark:true,bg:'#0e0620',g:'34,16,62',t:'242,236,255',acc:'oklch(.8 .15 305)',on:'#0e0620',cos:{sky:['#0a0418','#1a0a33','#2a0d3d'],neb:['#b04dff','#6a3dff','#ff6fd8'],aur:['#9b5cff','#ff7ae0','#6d7bff'],star:'#f1e6ff',glow:'#b78bff',bub:{mid:'#e2d6ff',low:'#f3d0f0',rim:['#ff9ff0','#b9a6ff','#9fd0ff'],glow:'#c3a3ff'}}},
pearl:{name:'Celestial Pearl',dark:false,bg:'#eef1f8',g:'255,255,255',a:.5,lm:1,t:'28,32,52',acc:'oklch(.58 .13 265)',cos:{sky:['#f7f6fc','#e4ecfa','#efe6f7'],neb:['#a9c8ff','#ffc8e6','#c9b8ff'],aur:['#b8d4ff','#f2c9ef','#cfe8ff'],star:'#7f8cb8',glow:'#c8d8ff',bub:{mid:'#f4f7ff',low:'#e6e1fb',rim:['#ffd6ef','#cfe3ff','#e3d6ff'],glow:'#d6e2ff'}}},
blackhole:{name:'Black Hole',dark:true,bg:'#000000',g:'14,12,10',a:.8,t:'246,242,236',acc:'oklch(.8 .14 65)',on:'#000000',cos:{sky:['#000000','#030201','#070402'],neb:['#ff9a3c','#6a3210','#ffcc80'],aur:['#ff9a3c','#ffb35c','#c0601a'],star:'#fff3e0',glow:'#ffae5a',ring:'#ffb15e',core:true,bub:{mid:'#dfe2e8',low:'#b9bfca',rim:['#ffb35c','#ffd59a','#e0e4ea'],glow:'#ffae5a'}}},
saturn:{name:'Saturn',dark:true,bg:'#0b0705',g:'40,26,16',t:'252,242,226',acc:'oklch(.82 .12 75)',on:'#0b0705',cos:{sky:['#070403','#1a0f08','#2b1a0c'],neb:['#e0a050','#8a5a2a','#ffd28a'],aur:['#d79a4f','#f2c27a','#9a6a3a'],star:'#fff1d6',glow:'#f0b060',ring:'#e8c088',bub:{mid:'#f7ead6',low:'#e8cfae',rim:['#ffd28a','#f0a860','#fff0d0'],glow:'#f0c080'}}},
oceanu:{name:'Ocean Universe',dark:true,bg:'#021420',g:'8,40,54',t:'226,246,250',acc:'oklch(.82 .12 195)',on:'#021420',cos:{sky:['#010c16','#03202e','#04283a'],neb:['#22d3c5','#1a6fb0','#3fe0ff'],aur:['#22e0d0','#3fb8ff','#1f8fa0'],star:'#e6fbff',glow:'#3fe0d0',bub:{mid:'#cdf6f6',low:'#bfe4f2',rim:['#5ff0e6','#8fd8ff','#c6fff6'],glow:'#4fe8dc'}}},
stardust:{name:'Stardust',dark:false,bg:'#f2e9f1',g:'255,250,253',a:.52,lm:1,t:'46,30,52',acc:'oklch(.6 .14 345)',cos:{sky:['#f7eaf0','#ece6f6','#eef0f6'],neb:['#ffb8d2','#c9b8f0','#d8dde8'],aur:['#ffc6dc','#d6c6f6','#e6e9f2'],star:'#9a7cb0',glow:'#f0c6e0',bub:{mid:'#fbf2f8',low:'#eadff5',rim:['#ffb8d8','#d0c0ff','#e6eaf2'],glow:'#f2cde4'}}},
frosted:{name:'Frosted Galaxy',dark:false,bg:'#cddff0',g:'250,253,255',a:.55,lm:1,t:'16,34,52',acc:'oklch(.52 .12 235)',cos:{sky:['#9fbfe2','#cfe2f4','#b8cdee'],neb:['#ffffff','#8fc0ff','#c8d8ff'],aur:['#e6f4ff','#9fd0ff','#cfe0ff'],star:'#ffffff',glow:'#e6f2ff',bub:{mid:'#f2f8ff',low:'#d6e6f8',rim:['#ffffff','#a8d4ff','#d6e0ff'],glow:'#e6f2ff'}}}};

/** Cosmic themes without an explicit wallpaper get one generated from their palette. */
const cosmicWall = (c: CosmicPalette) =>
  `radial-gradient(55% 45% at 18% 18%, ${c.neb[0]}55, transparent 70%), radial-gradient(50% 45% at 85% 72%, ${c.neb[1]}66, transparent 70%), radial-gradient(40% 35% at 60% 30%, ${c.neb[2]}44, transparent 70%), linear-gradient(180deg, ${c.sky[0]}, ${c.sky[1]} 60%, ${c.sky[2]})`
Object.values(THEMES).forEach((p) => {
  if (p.cos && !p.wall) p.wall = cosmicWall(p.cos)
})

export const WALLS: Record<string, (dark: boolean) => string> = {
  aurora: (d) =>
    `radial-gradient(55% 45% at 10% 5%, oklch(${d ? 0.4 : 0.86} .08 240 / .85), transparent 70%), radial-gradient(45% 40% at 95% 25%, oklch(${d ? 0.38 : 0.87} .08 175 / .7), transparent 70%), radial-gradient(55% 45% at 50% 110%, oklch(${d ? 0.36 : 0.88} .07 300 / .8), transparent 70%)`,
  dusk: (d) =>
    `radial-gradient(60% 50% at 0% 0%, oklch(${d ? 0.4 : 0.87} .08 40 / .85), transparent 70%), radial-gradient(60% 50% at 100% 100%, oklch(${d ? 0.36 : 0.86} .08 300 / .8), transparent 70%)`,
  mist: (d) => `radial-gradient(90% 60% at 50% 0%, oklch(${d ? 0.3 : 0.93} .025 250 / .95), transparent 75%)`,
}
/** Aurora wallpaper from three colours. */
export const auroraWall = (c: string[]) =>
  `radial-gradient(60% 50% at 18% 8%, ${c[0]}, transparent 70%), radial-gradient(50% 45% at 88% 28%, ${c[1]}, transparent 70%), radial-gradient(65% 55% at 50% 105%, ${c[2]}, transparent 72%)`

export const FONTS = {
  system: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Geist", "Helvetica Neue", sans-serif',
  geist: '"Geist", -apple-system, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", sans-serif',
  serif: 'ui-serif, "New York", "Source Serif 4", Georgia, serif',
} as const
export type FontId = keyof typeof FONTS

export interface CosmosSettings {
  on: boolean | null
  stars: boolean
  density: number
  size: number
  twinkle: number
  nebula: number
  aurora: number
  particles: number
  bubbles: number
  shoot: number
  speed: number
  parallax: number
  glow: number
  bright: number
}

/** The user's theme choices (persisted). */
export interface ThemeSettings {
  id: string
  cos: CosmosSettings
  bgStatic: boolean
  lowPerf: boolean
  staticBub: boolean
  hiContrast: boolean
  /** reflection strength 0..1.5 */
  refl: number
  /** elevation strength 0..1.5 */
  elev: number
  /** foreground contrast boost 0..1 */
  fgc: number
  /** accent hue override, null = theme accent */
  accent: number | null
  wall: 'theme' | 'none' | 'aurora' | 'dusk' | 'mist'
  alpha: number | null
  blur: number | null
  border: number | null
  radius: number | null
  font: FontId
  fs: number
  fill: boolean
  iw: number
  motion: number
  auto: boolean
  day: string
  night: string
  grad: [string, string, string] | null
  angle: number
  animBg: boolean
  speed: number
  reduce: boolean
  battery: boolean
  bub: number
  presets: { id: string; name: string; theme: Partial<ThemeSettings> }[]
}

export const DEFAULT_THEME: ThemeSettings = {
  id: 'andromeda',
  cos: { on: null, stars: true, density: 1, size: 1, twinkle: 1, nebula: 1, aurora: 1, particles: 1, bubbles: 1, shoot: 1, speed: 1, parallax: 1, glow: 1, bright: 1 },
  bgStatic: false, lowPerf: false, staticBub: false, hiContrast: false, refl: 1, elev: 1, fgc: 0, accent: null, wall: 'theme',
  alpha: null, blur: null, border: null, radius: null, font: 'system', fs: 15, fill: false, iw: 400, motion: 1, auto: false,
  day: 'glass', night: 'midnight', grad: null, angle: 135, animBg: true, speed: 1, reduce: false, battery: false, bub: 1, presets: [],
}
