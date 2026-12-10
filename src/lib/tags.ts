/**
 * A tag name as typed ("#Future  platform ") → the name to store ("Future platform").
 * Returns '' when nothing is left. An existing tag with the same name in another case is
 * reused, so "aquakart" and "Aquakart" never become two tags.
 */
export function cleanTag(raw: string, existing: readonly string[] = []): string {
  const name = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 32).trim()
  if (!name) return ''
  return existing.find((x) => x.toLowerCase() === name.toLowerCase()) ?? name
}
