/**
 * Fitness 3D engine: one exercise scene on one canvas. Loaded on demand (this module pulls in
 * three.js), so nothing here reaches the main bundle.
 *
 * - The figure, clips and equipment come from public/fitness3d/v1 (built by tools/fitness3d).
 *   Each file is fetched once per page and shared: every viewer clones the cached figure
 *   (geometry shared; materials per viewer, since highlights differ).
 * - Rendering is on demand: frames run only while the clip plays, the camera moves or eases,
 *   or auto-rotate is on, and never while the viewer is hidden (off screen, background tab).
 * - The camera orbits independently of the animation: the clip moves the figure, the controls
 *   move the camera.
 * - Quality follows the device (pixel ratio, antialias, environment lighting) and steps down
 *   by itself when frames take too long. dispose() frees the GPU memory and the WebGL context.
 */
import {
  ACESFilmicToneMapping,
  AnimationAction,
  Box3,
  AnimationClip,
  AnimationMixer,
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  Sphere,
  Spherical,
  Texture,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { assetUrl, loadManifest, type ManifestClip } from './registry'

export type Quality = 'low' | 'medium' | 'high'
export type View = 'default' | 'front' | 'side' | 'rear'
export interface Palette {
  primary: string
  secondary: string
  neutral: string
  /** light or dark surroundings: sets the shadow strength */
  dark: boolean
}
export interface Highlight {
  primary: string[]
  secondary: string[]
  on: boolean
  selected: string | null
}

// ------------------------------------------------------------------ shared, cached assets
/** assets use KHR_mesh_quantization (no decoder, no WebAssembly: the CSP is script-src 'self') */
const loader = new GLTFLoader()
const cache = new Map<string, Promise<GLTF>>()

/** `hash` (from the manifest) makes the URL change whenever the file does, so caches never serve an old clip */
function gltf(path: string, hash?: string): Promise<GLTF> {
  let p = cache.get(path)
  if (!p) {
    p = loader.loadAsync(assetUrl(path) + (hash ? `?v=${hash}` : ''))
    p.catch(() => cache.delete(path)) // a failed load can be retried
    cache.set(path, p)
  }
  return p
}
/** what has been fetched so far (for tests and the performance report) */
export function cachedAssets(): string[] {
  return [...cache.keys()]
}

export function detectQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  const cores = nav.hardwareConcurrency || 4
  if ((nav.deviceMemory && nav.deviceMemory <= 2) || cores <= 2 || nav.connection?.saveData) return 'low'
  if (cores >= 8 && matchMedia('(pointer: fine)').matches) return 'high'
  return 'medium'
}

let hasWebgl: boolean | null = null
/** checked once per page; the probe context is released at once (browsers cap live contexts) */
export function webglAvailable(): boolean {
  if (hasWebgl !== null) return hasWebgl
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null
    hasWebgl = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    hasWebgl = false
  }
  return hasWebgl
}

const PIXEL_RATIO: Record<Quality, number> = { low: 1, medium: 1.5, high: 2 }
const DEG = Math.PI / 180
const VIEW_AZ: Record<Exclude<View, 'default'>, number> = { front: 0, side: 90, rear: 180 }

function shadowTexture(): Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(0,0,0,0.55)')
  grad.addColorStop(0.55, 'rgba(0,0,0,0.18)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
}

// ------------------------------------------------------------------ one scene
export class ExerciseScene {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(30, 1, 0.05, 50)
  readonly controls: OrbitControls
  quality: Quality
  /** frames rendered (read by tests and the benchmark: proves rendering stops when hidden) */
  frames = 0
  onFrame: (() => void) | null = null

  private figure: Object3D | null = null
  private meshes: SkinnedMesh[] = []
  private materials = new Map<string, MeshStandardMaterial>()
  private mixer: AnimationMixer | null = null
  private action: AnimationAction | null = null
  private props: Object3D[] = []
  private timer = new Timer()
  private raf = 0
  private looping = false
  private visible = true
  private playing = false
  private speed = 1
  private target = new Vector3(0, 0.95, 0)
  /** everything the movement sweeps through (figure over the rep, plus equipment): the camera frames it */
  private bounds = new Sphere(new Vector3(0, 0.95, 0), 1.2)
  private box = new Box3(new Vector3(-0.5, 0, -0.4), new Vector3(0.5, 1.9, 0.4))
  private touched = false
  /** CSS pixels at the bottom covered by the control bar: the movement is centred above it */
  private inset = 0
  private size = new Vector2(1, 1)
  private defaultView: [number, number] = [35, 8]
  private tween: { from: Spherical; to: Spherical; t: number } | null = null
  private slow = 0
  private disposed = false
  private ground: Mesh
  private envTex: Texture | null = null
  private palette: Palette = { primary: '#ff7a1a', secondary: '#ffc08a', neutral: '#c8ccd4', dark: false }
  private highlight: Highlight = { primary: [], secondary: [], on: true, selected: null }
  private reduced: boolean

  constructor(canvas: HTMLCanvasElement, opts: { quality?: Quality; reducedMotion?: boolean } = {}) {
    this.quality = opts.quality ?? detectQuality()
    this.reduced = !!opts.reducedMotion
    this.renderer = new WebGLRenderer({ canvas, antialias: this.quality !== 'low', alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, PIXEL_RATIO[this.quality]))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x000000, 0)

    this.scene.add(new HemisphereLight(0xffffff, 0x7a808c, 0.85))
    const key = new DirectionalLight(0xffffff, 2.5)
    key.position.set(2.5, 4, 3)
    const rim = new DirectionalLight(0xdfe8ff, 1.3)
    rim.position.set(-3, 2.5, -3)
    const fill = new DirectionalLight(0xffffff, 0.7)
    fill.position.set(-2.5, 1.2, 2.5)
    this.scene.add(key, rim, fill)
    this.ground = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }))
    this.ground.rotation.x = -Math.PI / 2
    this.ground.position.y = 0.002
    this.scene.add(this.ground)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = !this.reduced
    this.controls.dampingFactor = 0.09
    this.controls.enablePan = false
    this.controls.minDistance = 1.6
    this.controls.maxDistance = 8
    this.controls.minPolarAngle = 8 * DEG
    this.controls.maxPolarAngle = 172 * DEG
    this.controls.rotateSpeed = 0.8
    this.controls.autoRotateSpeed = 1.6
    this.controls.addEventListener('start', () => ((this.tween = null), (this.touched = true)))
    this.controls.addEventListener('change', () => this.kick())
  }

  // ---------------------------------------------------------------- loading
  async load(clipId: string, camera: [number, number] | undefined): Promise<ManifestClip> {
    const m = await loadManifest()
    const meta = m.clips[clipId]
    if (!meta) throw new Error(`No 3D movement "${clipId}"`)
    const [fig, clip] = await Promise.all([gltf('figure.glb', m.hash?.figure), gltf(`clips/${clipId}.glb`, meta.hash)])
    if (this.disposed) return meta
    if (!this.figure) this.mountFigure(fig)
    this.mountClip(clip.animations[0], meta)
    this.defaultView = camera ?? [35, 8]
    this.frame(meta)
    this.kick()
    this.environment()
    return meta
  }

  /**
   * Soft studio reflections on capable devices only, built after the first frame is on screen
   * (the pre-pass costs tens of milliseconds on a GPU and seconds in software rendering).
   */
  private environment() {
    if (this.quality !== 'high' || this.envTex) return
    const run = () => {
      if (this.disposed || this.envTex) return
      const pm = new PMREMGenerator(this.renderer)
      this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture
      pm.dispose()
      this.scene.environment = this.envTex
      this.scene.environmentIntensity = 0.45
      this.kick()
    }
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    if (idle) idle(run, { timeout: 1500 })
    else setTimeout(run, 300)
  }

  /**
   * Measure the space the movement uses (the figure at several points of the rep, and the
   * equipment) and aim the camera and the contact shadow at it, unless the person has already
   * moved the camera.
   */
  private frame(meta: ManifestClip) {
    if (!this.figure || !this.mixer || !this.action) return
    const box = new Box3()
    const keep = this.action.time
    const d = this.action.getClip().duration
    for (const t of [0, d * 0.25, meta.peak ?? d / 2, d * 0.75]) {
      this.mixer.setTime(t)
      this.figure.updateMatrixWorld(true)
      for (const m of this.meshes) {
        m.computeBoundingSphere()
        const sp = m.boundingSphere!.clone().applyMatrix4(m.matrixWorld)
        box.expandByPoint(sp.center.clone().addScalar(sp.radius)).expandByPoint(sp.center.clone().addScalar(-sp.radius))
      }
      for (const p of this.props) box.union(new Box3().setFromObject(p))
    }
    this.mixer.setTime(keep)
    box.getBoundingSphere(this.bounds)
    this.box.copy(box)
    this.target.copy(this.bounds.center)
    const size = box.getSize(new Vector3())
    this.ground.scale.set(Math.max(0.9, size.x * 0.9), Math.max(0.9, size.z * 1.1), 1)
    this.ground.position.set(this.bounds.center.x, 0.002, this.bounds.center.z)
    this.controls.maxDistance = Math.max(8, this.fitDistance() * 1.8)
    if (!this.touched) this.view('default', false)
  }

  private mountFigure(fig: GLTF) {
    const root = cloneSkinned(fig.scene)
    this.meshes = []
    root.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) {
        const mesh = o as SkinnedMesh
        const muscle = String(mesh.userData.muscle ?? '')
        mesh.userData.muscle = muscle
        mesh.frustumCulled = false // skinned bounds don't follow the pose
        this.meshes.push(mesh)
      }
    })
    this.figure = root
    this.scene.add(root)
    this.applyHighlight()
  }

  private mountClip(anim: AnimationClip, meta: ManifestClip) {
    if (!this.figure) return
    this.mixer?.stopAllAction()
    this.mixer = new AnimationMixer(this.figure)
    this.action = this.mixer.clipAction(anim)
    this.action.setLoop(LoopRepeat, Infinity)
    this.action.play()
    this.mixer.timeScale = this.speed
    // a paused clip rests on its hardest point, so the still frame shows the movement
    this.mixer.setTime(this.playing ? 0 : (meta.peak ?? 0))
  }

  /**
   * The clip's equipment: each piece rides the figure bone its attachment point hangs from (a
   * prop bone for a bar held in both hands, a hand for a dumbbell) or stays in the world.
   * Returns the model names. Only this clip's equipment is fetched.
   */
  async loadEquipment(clipId: string): Promise<string[]> {
    const m = await loadManifest()
    const meta = m.clips[clipId]
    if (!meta) return []
    const [clip, parts] = await Promise.all([gltf(`clips/${clipId}.glb`, meta.hash), Promise.all(meta.equipment.map((e) => gltf(`equipment/${e.model}.glb`, m.hash?.[e.model])))])
    for (const p of this.props) p.removeFromParent()
    this.props = []
    if (this.disposed || !this.figure) return []
    meta.equipment.forEach((e, i) => {
      const point = clip.scene.getObjectByName(e.node)
      if (!point) return
      const holder = new Object3D()
      holder.name = e.node
      holder.position.copy(point.position)
      holder.quaternion.copy(point.quaternion)
      holder.scale.copy(point.scale)
      const host = (e.bone && this.figure!.getObjectByName(e.bone)) || this.scene
      host.add(holder)
      holder.add(parts[i].scene.clone())
      this.props.push(holder)
    })
    this.frame(meta)
    this.kick()
    return meta.equipment.map((e) => e.model)
  }

  // ---------------------------------------------------------------- look
  setPalette(p: Palette) {
    this.palette = p
    ;(this.ground.material as MeshBasicMaterial).opacity = p.dark ? 0.9 : 0.55
    this.applyHighlight()
  }

  setHighlight(h: Highlight) {
    this.highlight = h
    this.applyHighlight()
  }

  private mat(key: string, color: string, emissive: number): MeshStandardMaterial {
    let m = this.materials.get(key)
    if (!m) {
      m = new MeshStandardMaterial({ roughness: 0.52, metalness: 0.04 })
      this.materials.set(key, m)
    }
    m.color.set(color)
    m.emissive.set(color)
    m.emissiveIntensity = emissive
    return m
  }

  private applyHighlight() {
    const { primary, secondary, on, selected } = this.highlight
    const { palette: p } = this
    for (const mesh of this.meshes) {
      const mu = mesh.userData.muscle as string
      const role = !on || !mu ? 'n' : primary.includes(mu) ? 'p' : secondary.includes(mu) ? 's' : 'n'
      const sel = !!selected && mu === selected
      const color = role === 'p' ? p.primary : role === 's' ? p.secondary : p.neutral
      const emissive = role === 'p' ? 0.16 : role === 's' ? 0.06 : 0
      mesh.material = this.mat(`${role}${sel ? '*' : ''}`, sel && role === 'n' ? mixHex(p.neutral, p.primary, 0.35) : color, sel ? emissive + 0.32 : emissive)
    }
    this.kick()
  }

  /** the muscle under a screen point (null for neutral parts, equipment or empty space) */
  pick(clientX: number, clientY: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    const ray = new Raycaster()
    ray.setFromCamera(ndc, this.camera)
    // a skinned mesh caches its bounds from the pose of its first pick: refresh them for this frame
    for (const m of this.meshes) m.computeBoundingSphere()
    const hit = ray.intersectObjects([...this.meshes, ...this.props], true)[0]
    const mu = hit && (hit.object as SkinnedMesh).userData?.muscle
    return typeof mu === 'string' && mu ? mu : null
  }

  // ---------------------------------------------------------------- playback
  play() {
    this.playing = true
    this.timer.reset() // no jump for the time spent paused
    this.kick()
  }
  pause() {
    this.playing = false
    this.kick()
  }
  get isPlaying() {
    return this.playing
  }
  setSpeed(x: number) {
    this.speed = x
    if (this.mixer) this.mixer.timeScale = x
  }
  /** jump to a point of the rep, 0..1 (paused scrubbing) */
  seek(f: number) {
    if (!this.mixer || !this.action) return
    this.mixer.setTime(f * this.action.getClip().duration)
    this.kick()
  }
  get progress(): number {
    if (!this.action) return 0
    const d = this.action.getClip().duration
    return d ? (this.action.time % d) / d : 0
  }

  // ---------------------------------------------------------------- camera
  setAutoRotate(on: boolean) {
    this.controls.autoRotate = on && !this.reduced
    this.kick()
  }
  get autoRotate() {
    return this.controls.autoRotate
  }

  view(v: View, animate = true) {
    const [az, el] = v === 'default' ? this.defaultView : [VIEW_AZ[v], v === 'side' ? 6 : 8]
    const dist = this.fitDistance(az, el)
    const to = new Spherical(dist, (90 - el) * DEG, az * DEG)
    if (!animate || this.reduced) {
      this.tween = null
      this.camera.position.setFromSpherical(to).add(this.target)
      this.controls.target.copy(this.target)
      this.controls.update()
    } else {
      const from = new Spherical().setFromVector3(this.camera.position.clone().sub(this.target))
      // turn the short way round
      let d = to.theta - from.theta
      d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI
      to.theta = from.theta + d
      this.tween = { from, to, t: 0 }
    }
    this.kick()
  }

  /** distance at which the movement's box fills the view from this direction (azimuth, elevation) */
  private fitDistance(az = this.defaultView[0], el = this.defaultView[1]): number {
    // the free space round the target, as tangents of half-angles (see resize: inset)
    const t = Math.tan((this.camera.fov * DEG) / 2)
    const ins = Math.min(this.inset, this.size.y * 0.4)
    const full = this.size.y + ins
    const tv = (t * (this.size.y - ins)) / full
    const th = (t * this.size.x) / full
    const back = new Vector3().setFromSpherical(new Spherical(1, (90 - el) * DEG, az * DEG)) // target → camera
    const right = new Vector3(0, 1, 0).cross(back).normalize()
    const up = back.clone().cross(right).normalize()
    const c = this.box.getCenter(new Vector3())
    // each corner of the box must fall inside the view: offset / tangent, plus how far that corner
    // stands out towards the camera
    let d = 0
    for (let i = 0; i < 8; i++) {
      const p = new Vector3(i & 1 ? this.box.max.x : this.box.min.x, i & 2 ? this.box.max.y : this.box.min.y, i & 4 ? this.box.max.z : this.box.min.z).sub(c)
      const z = p.dot(back)
      d = Math.max(d, (Math.abs(p.dot(right)) * 1.06) / th + z, (Math.abs(p.dot(up)) * 1.06) / tv + z)
    }
    return Math.min(9, Math.max(1.6, d))
  }

  rotateBy(dAz: number, dEl: number) {
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target))
    s.theta += dAz * DEG
    s.phi = Math.min(this.controls.maxPolarAngle, Math.max(this.controls.minPolarAngle, s.phi - dEl * DEG))
    this.camera.position.setFromSpherical(s).add(this.controls.target)
    this.controls.update()
    this.kick()
  }
  zoomBy(f: number) {
    const off = this.camera.position.clone().sub(this.controls.target)
    const len = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, off.length() * f))
    this.camera.position.copy(this.controls.target).add(off.setLength(len))
    this.controls.update()
    this.kick()
  }

  // ---------------------------------------------------------------- frames
  setInset(px: number) {
    this.inset = Math.max(0, px)
    this.resize(this.size.x, this.size.y)
  }

  resize(w: number, h: number) {
    if (!w || !h) return
    this.size.set(w, h)
    this.renderer.setSize(w, h, false)
    // render the lower part of a taller frame: the target sits in the middle of the free space
    const ins = Math.min(this.inset, h * 0.4)
    this.camera.aspect = w / (h + ins)
    if (ins) this.camera.setViewOffset(w, h + ins, 0, ins, w, h)
    else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
    if (!this.touched && !this.tween && this.figure) this.view('default', false) // keep the movement framed
    this.kick()
  }

  setVisible(v: boolean) {
    this.visible = v
    if (!v) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else {
      this.timer.reset() // continue where it stopped, no jump for the hidden time
      this.kick()
    }
  }

  /** ask for a frame; the loop keeps going only while something moves */
  kick() {
    if (this.raf || !this.visible || this.disposed) return
    if (!this.looping) this.timer.reset() // the loop was idle: the next delta starts now
    this.looping = true
    this.raf = requestAnimationFrame(this.tick)
  }

  private tick = () => {
    this.raf = 0
    if (this.disposed || !this.visible) return
    const t0 = performance.now()
    this.timer.update()
    const dt = Math.min(0.1, this.timer.getDelta())
    if (this.playing && this.mixer) this.mixer.update(dt)
    let moving = this.playing || this.controls.autoRotate
    if (this.tween) {
      this.tween.t = Math.min(1, this.tween.t + 1 / 26)
      const k = 1 - Math.pow(1 - this.tween.t, 3)
      const { from, to } = this.tween
      const s = new Spherical(from.radius + (to.radius - from.radius) * k, from.phi + (to.phi - from.phi) * k, from.theta + (to.theta - from.theta) * k)
      this.camera.position.setFromSpherical(s).add(this.controls.target)
      if (this.tween.t >= 1) this.tween = null
      moving = true
    }
    const changed = this.controls.update(dt || 1 / 60)
    this.renderer.render(this.scene, this.camera)
    this.frames++
    this.onFrame?.()
    this.adapt(performance.now() - t0)
    if (moving || changed) this.kick()
    else this.looping = false
  }

  /** step quality down after sustained slow frames (CPU time per frame, not refresh rate) */
  private adapt(ms: number) {
    this.slow = ms > 22 ? this.slow + 1 : Math.max(0, this.slow - 1)
    if (this.slow < 45) return
    this.slow = 0
    const pr = this.renderer.getPixelRatio()
    if (pr > 1) {
      this.renderer.setPixelRatio(Math.max(1, pr - 0.5))
      this.quality = pr - 0.5 > 1 ? 'medium' : 'low'
      const s = this.renderer.getSize(new Vector2())
      this.renderer.setSize(s.x, s.y, false)
    }
  }

  // ---------------------------------------------------------------- teardown
  dispose() {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.controls.dispose()
    this.mixer?.stopAllAction()
    if (this.figure && this.mixer) this.mixer.uncacheRoot(this.figure)
    for (const m of this.materials.values()) m.dispose()
    const ground = this.ground.material as MeshBasicMaterial
    ground.map?.dispose()
    ground.dispose()
    this.ground.geometry.dispose()
    this.envTex?.dispose()
    // Geometry and equipment materials are shared through the asset cache. The renderer hooks a
    // 'dispose' listener on everything it uploads, and only dispose() unhooks it, so without this
    // every closed viewer (renderer and WebGL context) stays reachable from the cache. Disposing
    // drops GPU copies only: the data stays, and any other open viewer re-uploads on its next frame.
    const seen = new Set<{ dispose: () => void }>()
    this.scene.traverse((o) => {
      const m = o as Mesh & Partial<SkinnedMesh>
      if (m.geometry) seen.add(m.geometry)
      for (const mat of [m.material ?? []].flat()) seen.add(mat)
      if (m.isSkinnedMesh) m.skeleton?.dispose()
    })
    for (const x of seen) x.dispose()
    this.scene.clear()
    this.renderer.renderLists.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/** mix two #rrggbb colours */
export function mixHex(a: string, b: string, t: number): string {
  return '#' + new Color(a).lerp(new Color(b), t).getHexString()
}
