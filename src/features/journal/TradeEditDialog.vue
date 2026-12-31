<script setup lang="ts">
/** Log or edit one trade. The typed values stay until Aureon confirms the save. */
import { computed, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import type { ISODate } from '@/types'
import { useJournal } from './store'
import { nowIst, toBody, type Session, type TradeForm } from './engine'

const props = defineProps<{ id?: string; init?: { date?: ISODate; time?: string } }>()
const ui = useUi()
const j = useJournal()
const was = props.id ? j.byId(props.id) : undefined
/** kept for the life of the form: saving again after a lost answer writes the same row */
const id = was?.id ?? j.newId()
const str = (n: number | null | undefined) => (n == null ? '' : String(n))
const now = nowIst()
const f = reactive<TradeForm>({
  date: was?.date ?? props.init?.date ?? now.date,
  time: was ? (was.time ?? '') : (props.init?.time ?? (props.init?.date && props.init.date !== now.date ? '' : now.time)),
  symbol: was?.symbol ?? j.trades[0]?.symbol ?? '',
  session: (was?.session ?? j.trades[0]?.session ?? 'London') as Session,
  side: was?.side ?? 'buy',
  lot: str(was?.lot ?? 1),
  entry: str(was?.entry),
  exit: str(was?.exit),
  pl: was && !(was.exit === null && was.pl === 0) ? str(was.pl) : '',
  note: was?.note ?? '',
})
const gone = computed(() => !!props.id && !was)
const err = ref('')
const busy = ref(false)
const confirming = ref(false)
async function run(fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  err.value = ''
  try {
    await fn()
    ui.close('tradeEdit')
  } catch (e) {
    err.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
function save() {
  const r = toBody(f)
  if ('error' in r) return void (err.value = r.error)
  void run(() => j.save(id, r.body))
}
</script>

<template>
  <GlassDialog name="tradeEdit" :label="was ? 'Edit trade' : 'Log a trade'" icon="candlestick_chart" size="S">
    <p v-if="gone" class="m-0 text-text2">This trade is no longer in your journal.</p>
    <form v-else class="flex flex-col gap-3.5" autocomplete="off" @submit.prevent="save">
      <SegmentedControl v-model="f.side" label="Side" :options="[{ k: 'buy', l: 'Buy' }, { k: 'sell', l: 'Sell' }]" />
      <div class="grid grid-cols-2 gap-3">
        <label class="tf"><span class="label">Symbol</span><input v-model="f.symbol" class="field uppercase" maxlength="64" autocapitalize="characters" spellcheck="false" placeholder="e.g. XAUUSD" data-trade-symbol /></label>
        <label class="tf"><span class="label">Quantity (lots)</span><input v-model="f.lot" class="field" inputmode="decimal" /></label>
        <label class="tf"><span class="label">Day</span><input v-model="f.date" type="date" class="field" /></label>
        <label class="tf"><span class="label">Time (IST)</span><input v-model="f.time" type="time" class="field" /></label>
        <label class="tf"><span class="label">Entry price</span><input v-model="f.entry" class="field" inputmode="decimal" data-trade-entry /></label>
        <label class="tf"><span class="label">Exit price</span><input v-model="f.exit" class="field" inputmode="decimal" placeholder="Empty while open" data-trade-exit /></label>
      </div>
      <!-- a plain keyboard: phones' decimal pad has no minus sign -->
      <label class="tf"><span class="label">Profit or loss</span><input v-model="f.pl" class="field" placeholder="e.g. 250 or -120.50" data-trade-pl /></label>
      <div class="tf"><span class="label">Session</span><SegmentedControl v-model="f.session" label="Session" small :options="[{ k: 'Asia', l: 'Asia' }, { k: 'London', l: 'London' }, { k: 'NY', l: 'New York' }]" /></div>
      <label class="tf"><span class="label">Notes</span><textarea v-model="f.note" rows="3" maxlength="4000" class="field !h-auto resize-y py-2.5" placeholder="Why you took it, what you learned" /></label>
      <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
      <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
    </form>
    <template #footer="{ close }">
      <template v-if="confirming">
        <span class="min-w-0 flex-1 text-[.84em] text-text2">Delete this trade and any files attached to it? This can’t be undone.</span>
        <div class="flex gap-2">
          <button class="btn btn-quiet" :disabled="busy" @click="confirming = false">Keep</button>
          <button class="btn btn-danger" :disabled="busy" data-trade-delete @click="run(() => j.remove(id))">{{ busy ? 'Deleting…' : 'Delete' }}</button>
        </div>
      </template>
      <template v-else>
        <button v-if="was" class="icon-btn" aria-label="Delete trade" data-tip="Delete" @click="confirming = true"><span class="ms text-[20px]">delete</span></button>
        <span v-else />
        <div class="flex gap-2">
          <button class="btn btn-quiet" @click="close">{{ gone ? 'Close' : 'Cancel' }}</button>
          <button v-if="!gone" class="btn btn-primary" :disabled="busy" data-trade-save @click="save">{{ busy ? 'Saving…' : 'Save' }}</button>
        </div>
      </template>
    </template>
  </GlassDialog>
</template>

<style scoped>
.tf {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}
</style>
