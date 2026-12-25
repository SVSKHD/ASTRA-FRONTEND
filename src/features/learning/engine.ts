/** Small pure helpers of the Learning tab (no Vue, no network), unit-tested in __tests__. */

/** "1, 3, 7" → [1, 3, 7] when every entry is a whole day 1–365 and each is longer than the last */
export function parseIntervals(s: string): number[] | null {
  const parts = s.split(/[\s,]+/).filter(Boolean)
  if (!parts.length || parts.length > 12) return null
  const days = parts.map(Number)
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 365)) return null
  if (days.some((d, i) => i > 0 && d <= days[i - 1])) return null
  return days
}
