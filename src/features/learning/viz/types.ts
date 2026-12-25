/**
 * The visual learning engine (docs/learning/TRACKING.md, Phase 3). A simulation is pure: given its
 * parameters it builds a trace, a list of steps, each a full snapshot of what to draw, which code
 * line runs and which parts are active. The player only moves an index through that trace, so
 * stepping back, resetting and changing speed never recompute or drift, and tests can check
 * every step. Live simulations (e.g. flexbox, drawn by the browser's own layout) have no trace.
 */

/** A part of the picture that can be clicked: what it is, in a sentence or two. */
export interface Part {
  id: string
  label: string
  explain: string
}

export interface Step<S> {
  state: S
  /** 1-based line of the code panel that runs at this step (null = none) */
  line: number | null
  /** what happens at this step, one short sentence */
  note: string
  /** part ids to highlight */
  active: string[]
}

export type ParamSpec =
  | { key: string; label: string; kind: 'range'; min: number; max: number; step: number; unit?: string }
  | { key: string; label: string; kind: 'choice'; options: { value: string; label: string }[] }

export interface SimMeta {
  id: string
  title: string
  /** curriculum concept id this simulation teaches */
  concept: string
  language: string
  summary: string
  parts: Part[]
}
