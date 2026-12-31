/** Trade journal arithmetic (pure). Every number comes from logged trades; nothing is estimated. */
import { addDays, parseISO } from '@/lib/date'
import type { TradeBody, TradeRow } from '@/services/trades'
import type { ISODate } from '@/types'

export type Side = 'buy' | 'sell'
export type Session = 'Asia' | 'London' | 'NY'
export type Range = 'week' | 'month' | 'year' | 'all'

export interface Trade {
  id: string
  date: ISODate
  /** 'HH:MM' IST, or null when none was logged */
  time: string | null
  symbol: string
  session: string
  side: Side
  lot: number
  entry: number
  /** null while the trade has no exit yet (Aureon stores 0) */
  exit: number | null
  move: number
  pl: number
  note: string
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const hhmm = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s.trim())
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null
}

export function fromRow(r: TradeRow): Trade {
  return {
    id: r.id,
    date: r.ist_date.slice(0, 10),
    time: hhmm(r.ist_time),
    symbol: r.symbol,
    session: r.session,
    side: r.side === 'sell' ? 'sell' : 'buy',
    lot: num(r.lot),
    entry: num(r.entry),
    exit: num(r.exit) || null,
    move: num(r.move),
    pl: num(r.pl),
    note: r.note,
  }
}

export const isOpen = (t: Trade) => t.exit === null && t.pl === 0

/** the date and time in India now, whatever this device's time zone is (the columns are IST) */
export function nowIst(ms = Date.now()): { date: ISODate; time: string } {
  const s = new Date(ms + 330 * 60_000).toISOString()
  return { date: s.slice(0, 10), time: s.slice(11, 16) }
}

/** newest first */
export const byNewest = (a: Trade, b: Trade) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || a.id.localeCompare(b.id)

/** price move in the trade's favour (as Astra dev01 stores it), without float dust; 0 while open */
export function moveOf(side: Side, entry: number, exit: number | null): number {
  if (!entry || !exit) return 0
  return Number((side === 'buy' ? exit - entry : entry - exit).toFixed(8))
}

/** the form, as typed */
export interface TradeForm {
  date: ISODate
  time: string
  symbol: string
  session: Session
  side: Side
  lot: string
  entry: string
  exit: string
  pl: string
  note: string
}

/** null for an empty field, NaN for something that is not a number */
export const parseNumber = (s: string | number): number | null => {
  const t = String(s ?? '').trim().replace(/,/g, '').replace(/^[−–]/, '-')
  return t ? (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN) : null
}

/** the request for a form, or what is wrong with it */
export function toBody(f: TradeForm): { body: Omit<TradeBody, 'id'> } | { error: string } {
  if (!f.date) return { error: 'Choose the day of the trade' }
  if (!f.symbol.trim()) return { error: 'Add the symbol' }
  const lot = parseNumber(f.lot)
  const entry = parseNumber(f.entry)
  const exit = parseNumber(f.exit)
  const pl = parseNumber(f.pl)
  if (!lot || !(lot > 0)) return { error: 'Quantity must be more than 0' }
  if (!entry || !(entry > 0)) return { error: 'Add the entry price' }
  if (exit !== null && !(exit > 0)) return { error: 'The exit price must be more than 0 (leave it empty while the trade is open)' }
  if (Number.isNaN(pl)) return { error: 'Profit or loss must be a number, e.g. -120.50' }
  if (exit !== null && pl === null) return { error: 'Add the profit or loss (0 if it broke even)' }
  return {
    body: {
      ist_date: f.date, ist_time: f.time, symbol: f.symbol.trim().toUpperCase(), session: f.session, side: f.side,
      lot: String(lot), entry: String(entry), exit: String(exit ?? 0), move: String(moveOf(f.side, entry, exit)), pl: String(pl ?? 0), note: f.note.trim(),
    } as Omit<TradeBody, 'id'>,
  }
}

export interface Summary {
  count: number
  open: number
  wins: number
  losses: number
  pl: number
  /** wins out of closed trades, null without any */
  winRate: number | null
}
export function summarize(list: Trade[]): Summary {
  const closed = list.filter((t) => !isOpen(t))
  const wins = closed.filter((t) => t.pl > 0).length
  return {
    count: list.length,
    open: list.length - closed.length,
    wins,
    losses: closed.filter((t) => t.pl < 0).length,
    pl: Number(closed.reduce((s, t) => s + t.pl, 0).toFixed(8)),
    winRate: closed.length ? wins / closed.length : null,
  }
}

/** first day of a range that ends today; null for all */
export function rangeStart(r: Range, today: ISODate, weekStart = 1): ISODate | null {
  if (r === 'all') return null
  if (r === 'year') return today.slice(0, 4) + '-01-01'
  if (r === 'month') return today.slice(0, 7) + '-01'
  return addDays(today, -((parseISO(today).getDay() - weekStart + 7) % 7))
}

/** trades by day, newest day first */
export function byDay(list: Trade[]): { date: ISODate; items: Trade[]; pl: number }[] {
  const m = new Map<ISODate, Trade[]>()
  for (const t of [...list].sort(byNewest)) m.set(t.date, [...(m.get(t.date) ?? []), t])
  return [...m].map(([date, items]) => ({ date, items, pl: summarize(items).pl }))
}

/** "+1,250.50", "−80", "0": no currency, because Aureon does not record one */
export function signed(n: number): string {
  const s = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })
  return s === '0' ? '0' : (n > 0 ? '+' : '−') + s
}
export const price = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 8 })
/** what the calendar shows: "XAUUSD buy · +120" */
export const tradeTitle = (t: Trade) => `${t.symbol || 'Trade'} ${t.side} · ${isOpen(t) ? 'open' : signed(t.pl)}`
/** calendar hue: green won, red lost, blue open or even */
export const tradeHue = (t: Trade) => (t.pl > 0 ? 150 : t.pl < 0 ? 25 : 255)
