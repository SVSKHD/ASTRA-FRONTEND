/** The project vocabulary (Settings → synced): terms corrections and extraction keep exactly. */
import { computed } from 'vue'
import { useSettings } from '@/stores/settings'

export const vocabulary = computed<string[]>(() => {
  const v = useSettings().s.aiVocabulary
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 200) : []
})
export function addTerm(t: string) {
  const s = useSettings().s
  const term = t.trim().slice(0, 60)
  if (!term || s.aiVocabulary.some((x) => x.toLowerCase() === term.toLowerCase())) return
  s.aiVocabulary = [...s.aiVocabulary, term]
}
export function removeTerm(t: string) {
  const s = useSettings().s
  s.aiVocabulary = s.aiVocabulary.filter((x) => x !== t)
}

/**
 * What a correction must not change: numbers, times, dates and vocabulary terms. Returns the ones
 * in the original that the corrected text no longer contains, so the review can flag them.
 */
export function guardChanges(original: string, corrected: string, vocab: string[]): string[] {
  // compare whole numbers (with their time, date or unit), never substrings: "2" inside "2650" is not "2"
  const nums = (t: string) => [...t.matchAll(/\d+(?:[.,:/-]\d+)*(?:\s?(?:am|pm|%|k|m)\b)?/gi)].map((m) => m[0].toLowerCase().replace(/\s+/g, ''))
  const left = nums(corrected)
  const out: string[] = []
  for (const n of nums(original)) {
    const i = left.indexOf(n)
    if (i === -1) out.push(n)
    else left.splice(i, 1)
  }
  for (const v of vocab) {
    const inOrig = new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(original)
    const exact = new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(corrected)
    if (inOrig && !exact) out.push(v)
  }
  return out
}
