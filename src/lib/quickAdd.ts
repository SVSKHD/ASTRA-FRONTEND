import { TODAY, addDays, pad } from './date'

/**
 * Parse quick-add text: "Call Ravi tomorrow 4pm #aquakart" →
 * { title: 'Call Ravi', date: tomorrow, time: '16:00', tags: ['aquakart'] }.
 */
export function parseQuickAdd(txt: string, defaultDate: string) {
  let date = defaultDate
  let time: string | null = null
  const tags: string[] = []
  const words: string[] = []
  txt.split(/\s+/).filter(Boolean).forEach((w) => {
    const lw = w.toLowerCase()
    const m = lw.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/)
    if (w[0] === '#' && w.length > 1) tags.push(lw.slice(1))
    else if (lw === 'today') date = TODAY
    else if (lw === 'tomorrow' || lw === 'tmrw') date = addDays(TODAY, 1)
    else if (m && (m[2] || m[3]) && +m[1] < 24) {
      let h = +m[1]
      if (m[3] === 'pm' && h < 12) h += 12
      if (m[3] === 'am' && h === 12) h = 0
      time = pad(h) + ':' + (m[2] || '00')
    } else words.push(w)
  })
  return { title: words.join(' '), date, time: time as string | null, tags }
}
