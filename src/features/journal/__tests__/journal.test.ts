import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }))
vi.mock('@/services/trades', () => ({ tradesApi: api, tradesAvailable: () => true }))

import { ApiError } from '@/api/client'
import { chip, itemsOn } from '@/features/calendar/items'
import { itemsOn as agendaItems } from '@/features/todo/tasks'
import { TODAY, addDays } from '@/lib/date'
import type { TradeRow } from '@/services/trades'
import { byDay, fromRow, moveOf, nowIst, rangeStart, signed, summarize, toBody, type TradeForm } from '../engine'
import { useJournal } from '../store'

const row = (o: Partial<TradeRow> = {}): TradeRow => ({
  id: 'a', ist_date: TODAY, ist_time: '09:30:00', entry_at: null, exit_at: null, ts: null, broker_offset_minutes: 180, symbol: 'XAUUSD', session: 'London', side: 'buy',
  lot: '1', entry: '100', exit: '110', move: '10', pl: '120.5', note: '', signal_id: null, time_estimated: false, created_at: TODAY + 'T00:00:00Z', updated_at: TODAY + 'T00:00:00Z', ...o,
})
const form = (o: Partial<TradeForm> = {}): TradeForm => ({ date: TODAY, time: '09:30', symbol: ' xauusd ', session: 'London', side: 'buy', lot: '1', entry: '1,100.1', exit: '1100.3', pl: '20', note: '', ...o })

beforeEach(() => {
  setActivePinia(createPinia())
  Object.values(api).forEach((f) => f.mockReset())
})

describe('journal arithmetic', () => {
  it('reads Aureon rows; a trade without an exit is open', () => {
    expect(fromRow(row())).toMatchObject({ time: '09:30', exit: 110, pl: 120.5 })
    expect(fromRow(row({ ist_time: '', exit: '0', pl: '0' }))).toMatchObject({ time: null, exit: null })
  })
  it('counts only closed trades in the win rate', () => {
    const list = [row(), row({ id: 'b', pl: '-20.5' }), row({ id: 'c', exit: '0', pl: '0' })].map(fromRow)
    expect(summarize(list)).toEqual({ count: 3, open: 1, wins: 1, losses: 1, pl: 100, winRate: 0.5 })
    expect(summarize([]).winRate).toBeNull()
  })
  it('turns the form into a request, or says what is missing', () => {
    const r = toBody(form())
    expect(r).toMatchObject({ body: { symbol: 'XAUUSD', entry: '1100.1', exit: '1100.3', move: '0.2', pl: '20' } })
    expect(toBody(form({ exit: '', pl: '' }))).toMatchObject({ body: { exit: '0', move: '0', pl: '0' } })
    expect(toBody(form({ pl: '−12.5' }))).toMatchObject({ body: { pl: '-12.5' } })
    for (const bad of [{ symbol: ' ' }, { lot: '0' }, { entry: 'x' }, { pl: 'abc' }, { pl: '' }, { date: '' }]) expect(toBody(form(bad))).toHaveProperty('error')
  })
  it('moves, ranges, days and labels', () => {
    expect(moveOf('sell', 110, 100)).toBe(10)
    expect(rangeStart('week', '2026-01-07')).toBe('2026-01-05')
    expect(rangeStart('month', '2026-01-07')).toBe('2026-01-01')
    expect(byDay([row(), row({ id: 'b', ist_date: addDays(TODAY, -1) })].map(fromRow)).map((d) => d.date)).toEqual([TODAY, addDays(TODAY, -1)])
    expect([signed(1250.5), signed(-80), signed(0)]).toEqual(['+1,250.5', '−80', '0'])
    expect(nowIst(Date.UTC(2026, 0, 1, 20, 0))).toEqual({ date: '2026-01-02', time: '01:30' })
  })
})

describe('journal store and calendar', () => {
  it('shows each trade in the calendar and the day agenda, not draggable', async () => {
    api.list.mockResolvedValue([row(), row({ id: 'b', ist_date: addDays(TODAY, -3) })])
    await useJournal().load()
    const it1 = itemsOn(TODAY).find((i) => i.k === 'trade')!
    expect(it1).toMatchObject({ id: 'a', title: 'XAUUSD buy · +120.5', time: '09:30', allDay: false })
    expect(chip(it1, TODAY, false)).toMatchObject({ icon: 'candlestick_chart', drag: false })
    expect(agendaItems(TODAY).filter((i) => i.k === 'trade').map((i) => i.id)).toEqual(['a'])
  })
  it('a retry of a new trade uses the same id, and the stored move is kept when prices did not change', async () => {
    const j = useJournal()
    const id = j.newId()
    const { body } = toBody(form()) as Extract<ReturnType<typeof toBody>, { body: unknown }>
    api.create.mockRejectedValueOnce(new Error('offline')).mockImplementation(async (b) => row({ ...b }))
    await expect(j.save(id, body)).rejects.toThrow('offline')
    expect(j.trades).toEqual([])
    await j.save(id, body)
    expect(api.create.mock.calls.map((c) => c[0].id)).toEqual([id, id])
    api.update.mockImplementation(async (_id, b) => row({ ...body, ...b, id } as Partial<TradeRow>))
    await j.save(id, { ...body, note: 'late entry' })
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('move')
    expect(j.trades).toHaveLength(1)
  })
  it('says when Aureon has no trades route, and sign-out clears everything', async () => {
    const j = useJournal()
    api.list.mockRejectedValueOnce(new ApiError(404, 'Not Found'))
    await j.load()
    expect(j.missing).toBe(true)
    api.list.mockResolvedValue([row()])
    await j.load(true)
    expect([j.missing, j.trades.length]).toEqual([false, 1])
    j.reset()
    expect([j.ready, j.trades.length, itemsOn(TODAY).some((i) => i.k === 'trade')]).toEqual([false, 0, false])
  })
  it('an answer that arrives after sign-out is dropped', async () => {
    let done!: (r: TradeRow[]) => void
    api.list.mockReturnValue(new Promise((r) => (done = r)))
    const j = useJournal()
    const p = j.load()
    j.reset()
    done([row()])
    await p
    expect([j.ready, j.trades.length]).toEqual([false, 0])
  })
})
