export const uid = (p: string) => p + Math.random().toString(36).slice(2, 8)

/** Plain text from simple HTML. */
export const stripHtml = (h?: string | null) =>
  (h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

export const escapeHtml = (s: unknown) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Tag colour (hue → oklch), lighter in dark themes. */
export const tagColor = (h: number, dark: boolean) => `oklch(${dark ? 0.76 : 0.6} .14 ${h})`
export const tagSoft = (h: number, dark: boolean) => `oklch(${dark ? 0.76 : 0.6} .14 ${h} / ${dark ? 0.22 : 0.15})`

/** '#rrggbb' + alpha → rgba(). Non-hex colours pass through. */
export const hexA = (c: string | undefined, a: number) => {
  c = String(c || '#ffffff')
  if (c[0] !== '#') return c
  let h = c.slice(1)
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1).toFixed(3)})`
}

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
