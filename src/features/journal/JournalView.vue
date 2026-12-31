<script setup lang="ts">
/** Trade journal: totals of the period and every trade by day. The same trades show in Calendar. */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useActions } from '@/features/actions'
import { fmtTime, relDate } from '@/lib/date'
import { NEEDS_TRADES, useJournal } from './store'
import { byDay, isOpen, price, signed, summarize } from './engine'

const j = useJournal()
const act = useActions()
const days = computed(() => byDay(j.shown))
const sum = computed(() => summarize(j.shown))
const tone = (n: number) => (n > 0 ? 'text-ok' : n < 0 ? 'text-bad' : 'text-text2')
const stats = computed(() => [
  { k: 'Net P/L', v: signed(sum.value.pl), c: tone(sum.value.pl) },
  { k: 'Trades', v: String(sum.value.count), c: '' },
  { k: 'Won / lost', v: `${sum.value.wins} / ${sum.value.losses}`, c: '' },
  { k: 'Win rate', v: sum.value.winRate === null ? '—' : Math.round(sum.value.winRate * 100) + '%', c: '' },
])
</script>

<template>
  <div v-swipe-tabs="'Journal period'" class="relative flex h-full min-h-0 flex-col" data-journal>
    <div v-if="!j.available || j.missing" class="grid h-full place-items-center p-6 text-center">
      <div class="flex max-w-[400px] flex-col items-center gap-2">
        <span class="ms text-[44px] text-text3">{{ j.available ? 'cloud_off' : 'candlestick_chart' }}</span>
        <p class="m-0 font-[650]">{{ j.available ? NEEDS_TRADES : 'The journal keeps your trades on Aureon' }}</p>
        <p v-if="!j.available" class="m-0 text-[.88em] text-text2">This prototype build has no Aureon, so there is nothing to show here and nothing is simulated.</p>
        <button v-else class="btn btn-quiet mt-1" @click="j.load(true)">Check again</button>
      </div>
    </div>
    <div v-else-if="!j.ready" class="grid h-full place-items-center" aria-live="polite">
      <p v-if="j.error" role="alert" class="m-0 flex flex-col items-center gap-2 text-center text-[.9em] text-text2">
        {{ j.error }}
        <button class="btn btn-quiet" @click="j.load(true)">Retry</button>
      </p>
      <p v-else class="m-0 text-[.9em] text-text3">Loading your trades…</p>
    </div>
    <ScrollArea v-else content-class="flex flex-col gap-4 p-3 pb-10 md:p-4">
      <p v-if="j.error" role="alert" class="m-0 flex flex-wrap items-center gap-2 text-[.84em] text-bad">Not refreshed: {{ j.error }}<button class="chip" @click="j.load(true)">Retry</button></p>
      <dl class="m-0 grid flex-none grid-cols-2 gap-px overflow-hidden rounded-r2 bg-sep sm:grid-cols-4">
        <div v-for="s in stats" :key="s.k" class="flex min-w-0 flex-col gap-0.5 bg-glass-strong px-3 py-2.5">
          <dt class="text-[.74em] text-text3">{{ s.k }}</dt>
          <dd class="m-0 truncate text-[1.1em] font-[680] tabular-nums" :class="s.c">{{ s.v }}</dd>
        </div>
      </dl>
      <input v-if="j.trades.length" v-model="j.query" type="search" class="field flex-none" placeholder="Search symbol, session or note" aria-label="Search trades" autocomplete="off" />
      <div v-if="!days.length" class="flex flex-col items-center gap-2 py-12 text-center text-text3">
        <span class="ms text-[40px]">candlestick_chart</span>
        <span class="font-semibold text-text2">{{ j.query ? `No trades match “${j.query}”` : j.trades.length ? 'No trades in this period' : 'No trades logged yet' }}</span>
        <button v-if="!j.query" class="btn btn-quiet" @click="act.newTrade()">Log a trade</button>
      </div>
      <section v-for="d in days" :key="d.date" class="flex flex-col" :aria-label="relDate(d.date)">
        <div class="flex items-center gap-2 px-1 pb-1">
          <span class="label flex-1">{{ relDate(d.date) }}</span>
          <span class="text-[.8em] font-[650] tabular-nums" :class="tone(d.pl)">{{ signed(d.pl) }}</span>
        </div>
        <button v-for="t in d.items" :key="t.id" class="trow" data-trade @click="act.openTradeEntry(t.id)">
          <span class="ms text-[20px]" :class="isOpen(t) ? 'text-accent' : tone(t.pl)">{{ t.side === 'buy' ? 'trending_up' : 'trending_down' }}</span>
          <span class="flex min-w-0 flex-1 flex-col text-left">
            <span class="truncate font-[600]">{{ t.symbol || 'No symbol' }} <span class="font-[500] text-text2">{{ t.side === 'buy' ? 'Buy' : 'Sell' }} {{ price(t.lot) }}</span></span>
            <span class="truncate text-[.78em] text-text2">{{ [t.time ? fmtTime(t.time) : '', t.session, price(t.entry) + ' → ' + (t.exit === null ? '—' : price(t.exit))].filter(Boolean).join(' · ') }}</span>
            <span v-if="t.note" class="truncate text-[.78em] text-text3">{{ t.note }}</span>
          </span>
          <span class="flex-none font-[650] tabular-nums" :class="isOpen(t) ? 'text-text2' : tone(t.pl)">{{ isOpen(t) ? 'Open' : signed(t.pl) }}</span>
        </button>
      </section>
    </ScrollArea>
  </div>
</template>

<style scoped>
.trow {
  display: flex;
  min-height: 58px;
  min-width: 0;
  align-items: center;
  gap: 12px;
  padding: 7px 8px;
  border: 0;
  border-bottom: 1px solid var(--sep);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.trow:hover {
  background: var(--hover);
  border-radius: 10px;
}
</style>
