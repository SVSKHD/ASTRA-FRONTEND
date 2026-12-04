<script setup lang="ts">
/**
 * Animated space background (prototype `Cosmos`): a cached sky/nebula/galaxy-band/ring
 * layer plus live aurora ribbons, twinkling stars, dust, soap bubbles and the odd
 * shooting star, with pointer parallax. Re-seeds particles when `config.sig` changes,
 * repaints the cached sky when `config.sig2` changes, pauses while the tab is hidden,
 * runs at ~30fps in low-performance mode and draws a single frame when `still`.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CosmosConfig } from '@/theme/engine'
import { hexA } from '@/lib/util'

const props = defineProps<{ config: CosmosConfig }>()
const cv = ref<HTMLCanvasElement | null>(null)

interface Star { x: number; y: number; z: number; r: number; ph: number; sp: number }
interface Dust { x: number; y: number; z: number; r: number; vx: number; vy: number }
interface Bub { x: number; y: number; z: number; r: number; vy: number; ph: number }
interface Shoot { x: number; y: number; vx: number; vy: number; life: number; max: number }

const S = {
  stars: [] as Star[], dust: [] as Dust[], bubs: [] as Bub[], shoot: [] as Shoot[],
  key: '', bgKey: '', w: 1, h: 1, dpr: 1, mx: 0, my: 0, tx: 0, ty: 0,
  bg: null as HTMLCanvasElement | null, running: false, t: 0, last: 0, lf: 0,
}
let raf = 0
let alive = false
let ro: ResizeObserver | null = null
let ctx: CanvasRenderingContext2D | null = null
const R = Math.random
const TAU = 6.283

function size() {
  const c = cv.value
  const el = c?.parentElement
  if (!c || !el) return
  S.dpr = Math.min(window.devicePixelRatio || 1, props.config.low ? 1 : 1.5)
  S.w = Math.max(1, el.offsetWidth)
  S.h = Math.max(1, el.offsetHeight)
  c.width = Math.round(S.w * S.dpr)
  c.height = Math.round(S.h * S.dpr)
  S.key = ''
  S.bgKey = ''
}

function seed(o: CosmosConfig) {
  const n = o.stars ? Math.min(o.low ? 160 : 700, Math.round(((S.w * S.h) / 6500) * o.density)) : 0
  S.stars = Array.from({ length: n }, () => ({ x: R() * S.w, y: R() * S.h, z: 0.25 + R() * 0.75, r: (0.35 + R() * R() * 1.5) * o.size, ph: R() * TAU, sp: 0.5 + R() * 2.2 }))
  S.dust = Array.from({ length: Math.round((o.low ? 10 : 34) * o.particles) }, () => ({
    x: R() * S.w, y: R() * S.h, z: 0.3 + R() * 0.7, r: 0.5 + R() * 1.4, vx: (R() - 0.5) * 5, vy: -2 - R() * 6,
  }))
  S.bubs = Array.from({ length: Math.round((o.low ? 3 : 9) * o.bubbles) }, () => ({
    x: R() * S.w, y: R() * S.h, z: 0.4 + R() * 0.6, r: 5 + R() * R() * 20, vy: -3 - R() * 7, ph: R() * TAU,
  }))
  S.key = o.sig
}

function paintBg(o: CosmosConfig) {
  const pal = o.pal
  const W = S.w + 80
  const H = S.h + 80
  const M = Math.max(W, H)
  const b = S.bg || (S.bg = document.createElement('canvas'))
  b.width = Math.round(W * S.dpr)
  b.height = Math.round(H * S.dpr)
  const x = b.getContext('2d')
  if (!x) return
  x.setTransform(S.dpr, 0, 0, S.dpr, 0, 0)
  const g = x.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, pal.sky[0])
  g.addColorStop(0.6, pal.sky[1])
  g.addColorStop(1, pal.sky[2])
  x.fillStyle = g
  x.fillRect(0, 0, W, H)
  const blob = (cx: number, cy: number, r: number, col: string, al: number) => {
    const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    rg.addColorStop(0, hexA(col, al))
    rg.addColorStop(0.45, hexA(col, al * 0.45))
    rg.addColorStop(1, hexA(col, 0))
    x.fillStyle = rg
    x.fillRect(cx - r, cy - r, r * 2, r * 2)
  }
  x.globalCompositeOperation = pal.dark ? 'lighter' : 'source-over'
  const nb = o.nebula * (pal.dark ? 0.3 : 0.38)
  blob(W * 0.18, H * 0.2, M * 0.55, pal.neb[0], nb)
  blob(W * 0.86, H * 0.72, M * 0.5, pal.neb[1], nb)
  blob(W * 0.6, H * 0.3, M * 0.3, pal.neb[2], nb * 0.8)
  blob(W * 0.28, H * 0.88, M * 0.3, pal.neb[1], nb * 0.5)
  // galaxy band
  x.save()
  x.translate(W * 0.5, H * 0.46)
  x.rotate(-0.38)
  const gb = x.createLinearGradient(0, -H * 0.13, 0, H * 0.13)
  gb.addColorStop(0, hexA(pal.star, 0))
  gb.addColorStop(0.5, hexA(pal.star, o.nebula * (pal.dark ? 0.06 : 0.12)))
  gb.addColorStop(1, hexA(pal.star, 0))
  x.fillStyle = gb
  x.fillRect(-M, -H * 0.13, M * 2, H * 0.26)
  x.restore()
  blob(W * 0.5, -H * 0.06, M * 0.6, pal.glow, o.glow * (pal.dark ? 0.2 : 0.3))
  // planet ring / black hole
  if (pal.ring) {
    const cx = W * 0.74
    const cy = H * 0.28
    const rr = Math.min(W, H) * 0.22
    x.save()
    x.translate(cx, cy)
    x.rotate(-0.3)
    x.scale(1, 0.3)
    for (let i = 0; i < 4; i++) {
      x.beginPath()
      x.arc(0, 0, rr + i * 8, 0, TAU)
      x.strokeStyle = hexA(pal.ring, (0.26 - i * 0.055) * o.glow)
      x.lineWidth = 7 - i * 1.4
      x.stroke()
    }
    x.restore()
    if (pal.core) {
      x.globalCompositeOperation = 'source-over'
      const cg = x.createRadialGradient(cx, cy, rr * 0.18, cx, cy, rr * 0.5)
      cg.addColorStop(0, '#000')
      cg.addColorStop(0.7, '#000')
      cg.addColorStop(0.86, hexA(pal.ring, 0.5 * o.glow))
      cg.addColorStop(1, hexA(pal.ring, 0))
      x.fillStyle = cg
      x.beginPath()
      x.arc(cx, cy, rr * 0.5, 0, TAU)
      x.fill()
    } else blob(cx, cy, rr * 0.42, pal.ring, 0.35 * o.glow)
  }
  x.globalCompositeOperation = 'source-over'
  S.bgKey = o.sig2
}

function draw(now: number) {
  const o = props.config
  const pal = o.pal
  if (!ctx) return
  const dt = Math.min(0.05, (now - (S.last || now)) / 1000)
  S.last = now
  if (!o.still) S.t += dt * o.speed
  const t = S.t
  if (S.key !== o.sig) seed(o)
  if (S.bgKey !== o.sig2) paintBg(o)
  S.tx += (S.mx - S.tx) * 0.05
  S.ty += (S.my - S.ty) * 0.05
  const px = o.still ? 0 : S.tx * o.parallax
  const py = o.still ? 0 : S.ty * o.parallax
  ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  if (S.bg) ctx.drawImage(S.bg, -40 - px * 8, -40 - py * 8, S.w + 80, S.h + 80)

  // aurora ribbons
  if (o.aurora > 0) {
    ctx.globalCompositeOperation = pal.dark ? 'lighter' : 'source-over'
    for (let i = 0; i < 3; i++) {
      const col = pal.aur[i % pal.aur.length]
      const base = S.h * (0.14 + i * 0.09)
      const am = S.h * 0.055
      const dep = S.h * 0.3
      ctx.beginPath()
      ctx.moveTo(0, base)
      for (let k = 0; k <= 28; k++) {
        const X = (S.w * k) / 28
        const Y = base + Math.sin(X * 0.0045 + t * 0.32 * (1 + i * 0.3) + i * 2) * am + Math.sin(X * 0.012 - t * 0.2 + i) * am * 0.4
        ctx.lineTo(X, Y)
      }
      ctx.lineTo(S.w, base + dep)
      ctx.lineTo(0, base + dep)
      ctx.closePath()
      const g = ctx.createLinearGradient(0, base - am, 0, base + dep)
      g.addColorStop(0, hexA(col, 0))
      g.addColorStop(0.22, hexA(col, o.aurora * (pal.dark ? 0.15 : 0.16)))
      g.addColorStop(1, hexA(col, 0))
      ctx.fillStyle = g
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // stars
  ctx.fillStyle = pal.star
  for (const st of S.stars) {
    const tw = 1 - Math.min(1.5, o.twinkle) * 0.4 * (1 + Math.sin(t * st.sp * 1.6 + st.ph))
    ctx.globalAlpha = Math.max(0.06, Math.min(1, tw)) * (0.3 + 0.7 * st.z)
    const X = (((st.x + px * st.z * 16 + t * 1.5 * st.z) % S.w) + S.w) % S.w
    const Y = (((st.y + py * st.z * 16) % S.h) + S.h) % S.h
    ctx.beginPath()
    ctx.arc(X, Y, st.r * st.z + 0.25, 0, TAU)
    ctx.fill()
    if (st.r > 1.3) {
      ctx.globalAlpha *= 0.18
      ctx.beginPath()
      ctx.arc(X, Y, st.r * 3, 0, TAU)
      ctx.fill()
    }
  }

  // dust
  for (const d of S.dust) {
    if (!o.still) {
      d.x += d.vx * dt * o.speed
      d.y += d.vy * dt * o.speed
    }
    if (d.y < -5) {
      d.y = S.h + 5
      d.x = R() * S.w
    }
    if (d.x < -5) d.x = S.w + 5
    if (d.x > S.w + 5) d.x = -5
    ctx.globalAlpha = 0.22 * d.z * Math.min(1, o.particles)
    ctx.beginPath()
    ctx.arc(d.x + px * d.z * 20, d.y + py * d.z * 20, d.r, 0, TAU)
    ctx.fill()
  }

  // soap bubbles
  for (const b of S.bubs) {
    if (!o.still) {
      b.y += b.vy * dt * o.speed
      b.x += Math.sin(t * 0.6 + b.ph) * 0.12
    }
    if (b.y < -30) {
      b.y = S.h + 30
      b.x = R() * S.w
    }
    const X = b.x + px * b.z * 26
    const Y = b.y + py * b.z * 26
    const r = b.r
    ctx.globalAlpha = Math.min(1, 0.6 * b.z * o.bubbles)
    const g = ctx.createRadialGradient(X - r * 0.3, Y - r * 0.35, r * 0.1, X, Y, r)
    g.addColorStop(0, 'rgba(255,255,255,.04)')
    g.addColorStop(0.72, hexA(pal.bub.rim[1], 0.1))
    g.addColorStop(0.93, hexA(pal.bub.rim[0], 0.5))
    g.addColorStop(1, hexA(pal.bub.rim[2], 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(X, Y, r, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    ctx.beginPath()
    ctx.ellipse(X - r * 0.36, Y - r * 0.4, r * 0.22, r * 0.11, -0.6, 0, TAU)
    ctx.fill()
  }

  // shooting stars
  if (!o.still && o.shoot > 0 && R() < dt * 0.045 * o.shoot && S.shoot.length < 2) {
    const dir = R() < 0.5 ? -1 : 1
    S.shoot.push({ x: S.w * (0.2 + R() * 0.6), y: S.h * R() * 0.35, vx: dir * (260 + R() * 220), vy: 110 + R() * 90, life: 0, max: 0.8 + R() * 0.5 })
  }
  S.shoot = S.shoot.filter((z) => {
    z.life += dt
    if (z.life > z.max) return false
    z.x += z.vx * dt
    z.y += z.vy * dt
    const f = 1 - z.life / z.max
    const L = 0.16
    const g = ctx!.createLinearGradient(z.x, z.y, z.x - z.vx * L, z.y - z.vy * L)
    g.addColorStop(0, hexA(pal.star, 0.9 * f))
    g.addColorStop(1, hexA(pal.star, 0))
    ctx!.globalAlpha = 1
    ctx!.strokeStyle = g
    ctx!.lineWidth = 1.4
    ctx!.beginPath()
    ctx!.moveTo(z.x, z.y)
    ctx!.lineTo(z.x - z.vx * L, z.y - z.vy * L)
    ctx!.stroke()
    return true
  })
  ctx.globalAlpha = 1
}

function loop(now: number) {
  if (!alive) return
  const o = props.config
  if (document.hidden) {
    S.running = false
    return
  }
  // low-performance mode: ~30fps
  if (o.low && now - S.lf < 32) {
    raf = requestAnimationFrame(loop)
    return
  }
  S.lf = now
  draw(now)
  if (o.still) {
    S.running = false
    return
  }
  raf = requestAnimationFrame(loop)
}
function kick() {
  if (S.running || !alive) return
  S.running = true
  S.last = performance.now()
  raf = requestAnimationFrame(loop)
}
function restart() {
  S.running = false
  cancelAnimationFrame(raf)
  kick()
}

const onMove = (e: PointerEvent) => {
  S.mx = e.clientX / window.innerWidth - 0.5
  S.my = e.clientY / window.innerHeight - 0.5
}
const onVis = () => {
  if (!document.hidden) kick()
}

onMounted(() => {
  const c = cv.value
  ctx = c?.getContext('2d') || null
  if (!c || !ctx) return
  alive = true
  size()
  kick()
  ro = new ResizeObserver(() => {
    size()
    restart()
  })
  if (c.parentElement) ro.observe(c.parentElement)
  window.addEventListener('pointermove', onMove, { passive: true })
  document.addEventListener('visibilitychange', onVis)
})
onBeforeUnmount(() => {
  alive = false
  cancelAnimationFrame(raf)
  ro?.disconnect()
  window.removeEventListener('pointermove', onMove)
  document.removeEventListener('visibilitychange', onVis)
})

watch(
  () => {
    const c = props.config
    return [c.sig, c.sig2, c.still, c.low, c.aurora, c.twinkle, c.shoot, c.speed, c.parallax, c.nebula, c.glow].join('|')
  },
  () => {
    // dpr depends on low-performance mode
    const want = Math.min(window.devicePixelRatio || 1, props.config.low ? 1 : 1.5)
    if (want !== S.dpr) size()
    restart()
  },
)
</script>

<template>
  <canvas
    ref="cv"
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 h-full w-full"
    :style="{ filter: config.bright !== 1 ? `brightness(${config.bright})` : undefined }"
  />
</template>
