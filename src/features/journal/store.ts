/**
 * Trade journal state. Trades live on Aureon (services/trades.ts), never in this browser; the
 * Journal tab and the Calendar draw the same list, so a trade is one record in both.
 */
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { ApiError } from '@/api/client'
import { tradesApi, tradesAvailable, type TradeBody } from '@/services/trades'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { TODAY } from '@/lib/date'
import { uid } from '@/lib/util'
import { byNewest, fromRow, rangeStart, type Range, type Trade } from './engine'
import type { ISODate } from '@/types'

export const NEEDS_TRADES = 'The journal needs Aureon’s trades, which aren’t on this server yet.'
/** reopening the tab re-reads the list when it is older than this (other devices write too) */
const STALE_MS = 60_000

export const useJournal = defineStore('journal', () => {
  const ui = useUi()
  const settings = useSettings()
  const available = tradesAvailable()
  const trades = shallowRef<Trade[]>([])
  const ready = ref(false)
  const loading = ref(false)
  const missing = ref(false)
  const error = ref('')
  const range = ref<Range>('month')
  const query = ref('')
  let loadedAt = 0
  /** goes up at sign-out and at each write, so an older read never replaces newer data */
  let rev = 0

  const dayMap = computed(() => {
    const m = new Map<ISODate, Trade[]>()
    for (const t of trades.value) m.set(t.date, [...(m.get(t.date) ?? []), t])
    return m
  })
  const on = (ds: ISODate) => dayMap.value.get(ds) ?? []
  const byId = (id: string) => trades.value.find((t) => t.id === id)
  const shown = computed(() => {
    const from = rangeStart(range.value, TODAY, settings.s.weekStart)
    const q = query.value.trim().toLowerCase()
    return trades.value.filter((t) => (!from || t.date >= from) && (!q || (t.symbol + ' ' + t.note + ' ' + t.session).toLowerCase().includes(q)))
  })

  async function load(force = false) {
    if (!available || loading.value || (!force && ready.value && Date.now() - loadedAt < STALE_MS)) return
    loading.value = true
    error.value = ''
    const at = rev
    try {
      const rows = await tradesApi.list()
      if (at !== rev) return
      trades.value = rows.map(fromRow).sort(byNewest)
      missing.value = false
      ready.value = true
      loadedAt = Date.now()
    } catch (e) {
      if (at !== rev) return
      missing.value = e instanceof ApiError && (e.status === 404 || e.status === 405)
      error.value = (e as Error).message
    } finally {
      loading.value = false
    }
  }

  const put = (t: Trade) => {
    rev++
    trades.value = [...trades.value.filter((x) => x.id !== t.id), t].sort(byNewest)
  }
  const newId = () => uid('tr') + Date.now().toString(36)
  /** Save a new trade (id from newId, kept by the form so a retry never makes two) or a change. */
  async function save(id: string, body: Omit<TradeBody, 'id'>): Promise<Trade> {
    const was = byId(id)
    const { move, ...rest } = body
    // the stored move changes only when a price or the side did
    const priced = !was || was.side !== body.side || was.entry !== Number(body.entry) || (was.exit ?? 0) !== Number(body.exit)
    const t = fromRow(was ? await tradesApi.update(id, priced ? body : rest) : await tradesApi.create({ ...rest, move, id }))
    put(t)
    ui.toast(was ? 'Trade updated' : 'Trade logged · also in Calendar', 'candlestick_chart')
    return t
  }
  async function remove(id: string) {
    await tradesApi.remove(id)
    rev++
    trades.value = trades.value.filter((t) => t.id !== id)
    ui.toast('Trade deleted', 'delete')
  }
  /** the session ended: nothing of this account stays in memory */
  function reset() {
    rev++
    trades.value = []
    ready.value = missing.value = false
    error.value = query.value = ''
    loadedAt = 0
  }
  return { available, trades, ready, loading, missing, error, range, query, shown, on, byId, load, newId, save, remove, reset }
})
