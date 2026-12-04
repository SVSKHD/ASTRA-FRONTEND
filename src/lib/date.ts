/** Date helpers. Dates are local 'YYYY-MM-DD' strings, times are 'HH:MM', stamps are 'YYYY-MM-DDTHH:MM'. */
export const pad = (n: number) => String(n).padStart(2, '0')

/** Parse an ISO date (first 10 chars) as a local date. */
export const parseISO = (s: string) => {
  const [a, b, c] = s.slice(0, 10).split('-').map(Number)
  return new Date(a, b - 1, c)
}
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const addDays = (s: string, n: number) => {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
/** Today, fixed at load like the prototype so seed data and views agree. */
export const TODAY = toISO(new Date())
export const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const nowStamp = () => `${toISO(new Date())}T${hm()}`

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "Wed 3 Dec" */
export const fmtDate = (s: string) => {
  const d = parseISO(s)
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`
}
/** "Today" / "Tomorrow" / "Yesterday" / "Wed 3 Dec" */
export const relDate = (s: string) =>
  s === TODAY ? 'Today' : s === addDays(TODAY, 1) ? 'Tomorrow' : s === addDays(TODAY, -1) ? 'Yesterday' : fmtDate(s)
/** "9am", "2:30pm" */
export const fmtTime = (t?: string | null) => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}${m ? ':' + pad(m) : ''}${h < 12 ? 'am' : 'pm'}`
}
/** "Today, 9am" for a stamp */
export const fmtStamp = (st?: string | null) => (st ? `${relDate(st.slice(0, 10))}, ${fmtTime(st.slice(11, 16))}` : '—')
export const toMinutes = (t?: string | null) => {
  if (!t) return 0
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`
export const diffMinutes = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 6e4
/** "43m", "2h 15m", "3d" */
export const fmtDuration = (m?: number | null) => {
  if (m == null || isNaN(m) || m < 0) return '—'
  m = Math.round(m)
  if (m < 60) return m + 'm'
  const h = Math.floor(m / 60)
  if (h < 48) return h + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '')
  return Math.round(h / 24) + 'd'
}
export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
/** "just now", "4 min ago", "2h ago" */
export const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 6e4))
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + 'h ago'
}
