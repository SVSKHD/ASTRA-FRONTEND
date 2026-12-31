/**
 * The person's own trades on Aureon, the same rows Astra dev01 writes:
 *
 *   GET    /api/finance/trades?limit&offset     newest first, paged
 *   POST   /api/finance/trades                  the id is made here, so a repeat lands on the same row
 *   PATCH  /api/finance/trades/{row_id}
 *   DELETE /api/finance/trades/{row_id}         also deletes files attached to the trade
 *
 * Money travels as decimal strings. Dates and times are IST, as the columns say.
 */
import { aureon, must, useMockAdapters, type Schemas } from '@/api/client'

export type TradeRow = Schemas['app__schemas__finance__TradeOut']
export type TradeBody = Schemas['app__schemas__finance__TradeIn']
export type TradeChange = Schemas['app__schemas__finance__TradePatch']

const PAGE = 500

export const tradesAvailable = () => !useMockAdapters()

export const tradesApi = {
  async list(): Promise<TradeRow[]> {
    const out: TradeRow[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = must(await aureon.GET('/api/finance/trades', { params: { query: { limit: PAGE, offset } } }))
      out.push(...page.items)
      if (page.items.length < PAGE || out.length >= page.total) return out
    }
  },
  create: async (body: TradeBody) => must(await aureon.POST('/api/finance/trades', { body })),
  update: async (id: string, body: TradeChange) => must(await aureon.PATCH('/api/finance/trades/{row_id}', { params: { path: { row_id: id } }, body })),
  async remove(id: string) {
    const r = await aureon.DELETE('/api/finance/trades/{row_id}', { params: { path: { row_id: id } } })
    // already gone is fine
    if (r.response.status !== 404) must(r)
  },
}
