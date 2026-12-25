/**
 * Flexbox, live: the browser's own layout engine draws the container from the settings, so what
 * you see is real CSS, not a picture of it. The CSS panel is generated from the same settings and
 * the line of the setting changed last is highlighted.
 */
import type { Part, SimMeta } from './types'

export interface FlexSettings {
  direction: 'row' | 'row-reverse' | 'column' | 'column-reverse'
  justify: 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around' | 'space-evenly'
  align: 'stretch' | 'flex-start' | 'center' | 'flex-end' | 'baseline'
  wrap: 'nowrap' | 'wrap'
  gap: number
  items: number
  grow: number
}
export const DEFAULTS: FlexSettings = { direction: 'row', justify: 'flex-start', align: 'stretch', wrap: 'nowrap', gap: 8, items: 4, grow: 0 }
export const OPTIONS = {
  direction: ['row', 'row-reverse', 'column', 'column-reverse'],
  justify: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'],
  align: ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
  wrap: ['nowrap', 'wrap'],
} as const

/** the CSS for these settings, and the line each setting is on */
export function css(s: FlexSettings): { text: string; lineOf: Record<keyof FlexSettings, number> } {
  const rows = [
    '.container {',
    '  display: flex;',
    `  flex-direction: ${s.direction};`,
    `  justify-content: ${s.justify};`,
    `  align-items: ${s.align};`,
    `  flex-wrap: ${s.wrap};`,
    `  gap: ${s.gap}px;`,
    '}',
    '.item:nth-child(2) {',
    `  flex-grow: ${s.grow};`,
    '}',
  ]
  return { text: rows.join('\n'), lineOf: { direction: 3, justify: 4, align: 5, wrap: 6, gap: 7, grow: 10, items: 1 } }
}
export const isColumn = (s: FlexSettings) => s.direction.startsWith('column')

export const PARTS: Part[] = [
  { id: 'container', label: 'Flex container', explain: 'The element with display: flex. Its settings decide how its direct children (the items) are laid out along two axes.' },
  { id: 'main', label: 'Main axis', explain: 'The direction items are placed in, set by flex-direction (row = left to right, column = top to bottom; -reverse flips it). justify-content spaces items along this axis.' },
  { id: 'cross', label: 'Cross axis', explain: 'At right angles to the main axis. align-items positions items across it; stretch makes them fill it.' },
  { id: 'items', label: 'Flex items', explain: 'The direct children. flex-grow lets an item take a share of the free space on the main axis; with wrap they may form several lines.' },
]

export const META: SimMeta = {
  id: 'flexbox',
  title: 'CSS flexbox',
  concept: 'css.flexbox.container',
  language: 'css',
  summary: 'The main and cross axes of a flex container, and how flex-direction, justify-content, align-items, flex-wrap, gap and flex-grow move real items, live.',
  parts: PARTS,
}
