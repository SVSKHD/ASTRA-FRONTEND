/**
 * Shared state between Exercise3DViewer and its parts (model, equipment, highlighter,
 * playback controls). Types only from the engine: three.js stays in the lazy chunk.
 */
import type { InjectionKey, Ref, ShallowRef } from 'vue'
import type { ExerciseScene, View } from './engine'
import type { ManifestClip } from './registry'

export interface Viewer3D {
  engine: ShallowRef<ExerciseScene | null>
  meta: ShallowRef<ManifestClip | null>
  playing: Ref<boolean>
  speed: Ref<number>
  autoRotate: Ref<boolean>
  highlight: Ref<boolean>
  selected: Ref<string | null>
  fullscreen: Ref<boolean>
  canFullscreen: boolean
  reducedMotion: boolean
  compact: boolean
  name: string
  view: (v: View) => void
  toggleFullscreen: () => void
  /** a part failed to load: the viewer shows its fallback */
  fail: (e: unknown) => void
}

export const VIEWER_3D: InjectionKey<Viewer3D> = Symbol('viewer3d')

/** resolve any CSS colour (oklch, color-mix, var()) to #rrggbb by painting one pixel */
export function cssHex(el: Element, expr: string): string {
  const probe = document.createElement('span')
  probe.style.color = expr
  probe.style.display = 'none'
  el.appendChild(probe)
  const resolved = getComputedStyle(probe).color
  probe.remove()
  const c = document.createElement('canvas')
  c.width = c.height = 1
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return '#888888'
  g.fillStyle = '#000'
  g.fillRect(0, 0, 1, 1)
  g.fillStyle = resolved
  g.fillRect(0, 0, 1, 1)
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
  return '#' + [r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}
