<script setup lang="ts">
/** Body: bodyweight over time and body measurements, all entered by you (or a connected source later). */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { fmtDate, relDate } from '@/lib/date'
import { useFitness } from '../store'
import { fromKg } from '../engine'
import FitChart from '../FitChart.vue'
import { BODY_LABEL, toCm } from '../body'
import type { BodyMetric } from '../types'

const ui = useUi()
const s = useSettings()
const fit = useFitness()
const unit = computed(() => s.s.fitnessUnit)
const lu = computed(() => s.s.fitnessLength)
const kgOf = (m: BodyMetric) => (m.unit === 'lb' ? m.value * 0.45359237 : m.value)
const weights = computed(() => fit.body.filter((m) => m.kind === 'bodyweight').sort((a, b) => a.measured_at.localeCompare(b.measured_at)))
const pts = computed(() =>
  weights.value.slice(-60).map((m) => ({
    label: new Date(m.measured_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    value: fromKg(kgOf(m), unit.value),
    tip: `${fmtDate(m.measured_at.slice(0, 10))}: ${fromKg(kgOf(m), unit.value)} ${unit.value}`,
  })),
)
const latest = computed(() => {
  const by = new Map<string, BodyMetric[]>()
  for (const m of fit.body.filter((x) => x.kind !== 'bodyweight')) by.set(m.kind, [...(by.get(m.kind) ?? []), m])
  return [...by.entries()].map(([k, list]) => {
    const sorted = list.sort((a, b) => b.measured_at.localeCompare(a.measured_at))
    return { k, cur: sorted[0], prev: sorted[1] ?? null }
  })
})
const show = (m: BodyMetric) => (m.kind === 'body_fat_pct' ? `${m.value}%` : m.unit === 'kg' || m.unit === 'lb' ? `${fromKg(kgOf(m), unit.value)} ${unit.value}` : lu.value === 'cm' ? `${Math.round(toCm(m) * 10) / 10} cm` : `${Math.round((toCm(m) / 2.54) * 10) / 10} in`)
const diff = (a: BodyMetric, b: BodyMetric | null) => {
  if (!b) return ''
  const d = a.kind === 'body_fat_pct' ? a.value - b.value : lu.value === 'cm' ? toCm(a) - toCm(b) : (toCm(a) - toCm(b)) / 2.54
  if (Math.abs(d) < 0.05) return 'no change'
  return `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10}${a.kind === 'body_fat_pct' ? ' pts' : ' ' + lu.value}`
}
function rowMenu(e: MouseEvent, m: BodyMetric) {
  ui.openMenu(e, [{ icon: 'delete', label: 'Delete this entry', danger: true, run: () => fit.deleteBody(m) }])
}
const recent = computed(() => [...fit.body].sort((a, b) => b.measured_at.localeCompare(a.measured_at)).slice(0, 30))
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-3.5 p-3 pb-10 md:p-4">
    <section class="card" aria-label="Bodyweight">
      <div class="flex items-center gap-2">
        <h2 class="h flex-1">Bodyweight ({{ unit }})</h2>
        <button class="btn btn-primary" @click="ui.open('fitBody', { kind: 'bodyweight' })"><span class="ms text-[18px]">add</span>Weigh-in</button>
      </div>
      <FitChart kind="line" :zero="false" :points="pts" :height="160" :title="`Bodyweight in ${unit}`" empty="No weigh-ins yet" />
    </section>
    <section class="card" aria-label="Measurements">
      <div class="flex items-center gap-2">
        <h2 class="h flex-1">Measurements</h2>
        <button class="btn btn-quiet" @click="ui.open('fitBody', { kind: 'waist' })"><span class="ms text-[18px]">straighten</span>Add</button>
      </div>
      <p v-if="!latest.length" class="m-0 py-4 text-center text-[.86em] text-text3">Add waist, chest, arms and more to see changes over time.</p>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div v-for="x in latest" :key="x.k" class="tile">
          <span class="label">{{ BODY_LABEL[x.cur.kind] }}</span>
          <b class="tabular-nums">{{ show(x.cur) }}</b>
          <span class="text-[.74em] text-text3">{{ relDate(x.cur.measured_at.slice(0, 10)) }}{{ x.prev ? ' · ' + diff(x.cur, x.prev) : '' }}</span>
        </div>
      </div>
    </section>
    <section v-if="recent.length" class="card" aria-label="All entries">
      <h2 class="h">Entries</h2>
      <div v-for="m in recent" :key="m.id" class="erow">
        <span class="min-w-0 flex-1 truncate">{{ BODY_LABEL[m.kind] }} · <b class="tabular-nums">{{ show(m) }}</b></span>
        <span class="text-[.78em] text-text2">{{ fmtDate(m.measured_at.slice(0, 10)) }}{{ m.source !== 'manual' ? ' · ' + m.source : '' }}</span>
        <button class="icon-btn" :aria-label="`Options for ${BODY_LABEL[m.kind]} on ${fmtDate(m.measured_at.slice(0, 10))}`" @click="rowMenu($event, m)"><span class="ms text-[19px]">more_horiz</span></button>
      </div>
    </section>
  </ScrollArea>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.h {
  margin: 0;
  font-size: 0.95em;
  font-weight: 650;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px;
  border-radius: 12px;
  background: var(--fill);
}
.tile b {
  font-size: 1.15em;
}
.erow {
  display: flex;
  min-height: 44px;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--sep);
}
</style>
