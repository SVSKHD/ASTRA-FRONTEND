#!/usr/bin/env node
/**
 * Build the Fitness exercise catalogue from free-exercise-db (public domain, The Unlicense).
 *
 *   node scripts/fitness-catalogue.mjs <path to free-exercise-db>/dist/exercises.json <commit>
 *
 * Text only: the upstream photos have no clear licence, so image paths are dropped (see
 * docs/fitness/licensing.md). Short keys keep the lazy chunk small; ids stay the upstream ids so
 * history and Aureon's `cat:<id>` refs stay valid across updates.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [src, commit] = process.argv.slice(2)
if (!src || !commit) {
  console.error('usage: fitness-catalogue.mjs <exercises.json> <commit>')
  process.exit(1)
}
const raw = JSON.parse(readFileSync(src, 'utf8'))
const out = raw
  .map((e) => {
    const primary = [...new Set(e.primaryMuscles || [])]
    const secondary = [...new Set(e.secondaryMuscles || [])].filter((m) => !primary.includes(m))
    return {
      id: e.id,
      n: e.name.trim(),
      c: e.category,
      l: e.level,
      e: e.equipment || 'other',
      f: e.force || null,
      m: e.mechanic || null,
      p: primary,
      s: secondary,
      i: (e.instructions || []).map((x) => x.trim()).filter(Boolean),
    }
  })
  .sort((a, b) => a.n.localeCompare(b.n))
const meta = { source: 'https://github.com/yuhonas/free-exercise-db', commit, license: 'Unlicense (data only; photos not included)', count: out.length }
// the searchable index loads with the tab; instructions load when an exercise is opened
const instructions = Object.fromEntries(out.map((e) => [e.id, e.i]))
for (const e of out) delete e.i
writeFileSync(new URL('../src/features/fitness/data/exercises.json', import.meta.url), JSON.stringify({ meta, items: out }))
writeFileSync(new URL('../src/features/fitness/data/instructions.json', import.meta.url), JSON.stringify(instructions))
console.log(`wrote ${out.length} exercises`)
