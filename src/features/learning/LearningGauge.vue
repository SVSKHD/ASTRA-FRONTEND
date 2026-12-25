<script setup lang="ts">
/**
 * One dashboard indicator on a Gauge UI dial. The value is Aureon's, computed from evidence; with
 * no evidence the dial is an empty track and says so (never 0%, never a placeholder). The count
 * of answers it rests on and what it measures are always shown, so a high number from one
 * answer reads as what it is.
 */
import { computed } from 'vue'
import { Gauge, GaugeArc, GaugeTicks, GaugeTrack, GaugeValue, GaugeText } from '@/components/ui/gauge'
import type { Indicator } from './types'

const props = defineProps<{ ind: Indicator | null; label: string; signed?: boolean }>()
const has = computed(() => !!props.ind && props.ind.value != null)
const pct = computed(() => (has.value ? Math.round((props.ind!.value as number) * 100) : 0))
const color = computed(() => (props.signed ? (pct.value >= 0 ? 'var(--ok)' : 'var(--warn)') : 'var(--accent)'))
const valueText = computed(() => (!has.value ? 'no evidence yet' : props.signed ? `${pct.value > 0 ? '+' : ''}${pct.value} points` : `${pct.value}%`))
/** a true minus sign (U+2212) on the dial: the hyphen reads as a dash at this size */
const fmt = (v: number) => {
  const r = Math.round(v)
  return props.signed ? `${r > 0 ? '+' : r < 0 ? '\u2212' : ''}${Math.abs(r)}` : `${r}%`
}
</script>

<template>
  <div
    class="lg"
    role="meter"
    :aria-label="label"
    :aria-valuemin="signed ? -100 : 0"
    :aria-valuemax="100"
    :aria-valuenow="has ? pct : undefined"
    :aria-valuetext="`${valueText}${ind ? `, from ${ind.n} answer${ind.n === 1 ? '' : 's'}` : ''}`"
    :data-tip="ind?.basis"
  >
    <div class="dial" aria-hidden="true">
      <Gauge :value="pct" :min="signed ? -100 : 0" :max="100" :start-angle="50" :end-angle="310" :radius="80" :padding="14" fit="content" transition :initial-value="signed ? 0 : 0">
        <GaugeTrack :width="14" color="var(--text3)" :opacity="0.22" />
        <GaugeTicks :count="signed ? 2 : 4" :length="5" :width="1.6" :offset="-17" color="var(--text3)" :opacity="0.5" />
        <GaugeArc v-if="has" :width="14" :color="color" :from="signed ? 0 : undefined" />
        <GaugeValue v-if="has" :font-size="34" :y="6" color="var(--text)" :format="fmt" />
        <GaugeText v-else :font-size="30" :y="6" color="var(--text3)">—</GaugeText>
      </Gauge>
    </div>
    <span class="t">{{ label }}</span>
    <span class="n">{{ !ind || ind.n === 0 ? 'No evidence yet' : `${ind.n} answer${ind.n === 1 ? '' : 's'}` }}</span>
  </div>
</template>

<style scoped>
.lg {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 8px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
  text-align: center;
}
.dial {
  width: 100%;
  max-width: 132px;
  color: var(--text);
}
.t {
  font-size: 0.82em;
  font-weight: 620;
  line-height: 1.2;
}
.n {
  font-size: 0.72em;
  color: var(--text3);
  font-variant-numeric: tabular-nums;
}
</style>
