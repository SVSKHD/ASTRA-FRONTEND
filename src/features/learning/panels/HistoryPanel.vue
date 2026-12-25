<script setup lang="ts">
/** Learning history: every recorded answer, newest first, with its skill, credit and why it counted that much. */
import { onActivated } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { fmtStamp } from '@/lib/date'
import { useLearning } from '../store'
import { ACTIVITY_LABEL, SKILL_LABEL } from '../types'

const L = useLearning()
// sections stay alive (KeepAlive): reload each time History is shown
onActivated(() => L.loadHistory())
const name = (concept: string) => concept.split('.').slice(1).join(' › ').replace(/[-_]/g, ' ')
const local = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-2 p-3 pb-10 md:p-4">
    <p v-if="!L.history.length" class="m-0 py-10 text-center text-[.88em] text-text3">No answers recorded yet. Practice and assessments add rows here, each with how it counted toward your skills.</p>
    <ol v-else class="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Learning history">
      <li v-for="e in L.history" :key="e.id" class="item">
        <span class="ms text-[19px]" :class="e.outcome === 'pass' ? 'text-ok' : e.outcome === 'partial' ? 'text-warn' : 'text-bad'" :aria-label="e.outcome">{{ e.outcome === 'pass' ? 'check_circle' : e.outcome === 'partial' ? 'adjust' : 'cancel' }}</span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-[.88em] font-[620] capitalize">{{ name(e.concept) }} <span class="font-[500] normal-case text-text3">· {{ e.pack }} {{ e.pack_version }}</span></span>
          <span class="text-[.78em] text-text2">{{ ACTIVITY_LABEL[e.activity] }}{{ e.skill ? ` → ${SKILL_LABEL[e.skill]}` : '' }}</span>
          <span class="text-[.74em] text-text3 [text-wrap:pretty]">{{ e.why }}</span>
        </span>
        <span class="flex flex-none flex-col items-end gap-0.5">
          <b class="text-[.9em] tabular-nums">{{ Math.round(e.credit * 100) }}%</b>
          <span class="text-[.7em] text-text3">{{ fmtStamp(local(e.created_at)) }}</span>
        </span>
      </li>
    </ol>
    <button v-if="L.history.length < L.historyTotal" class="btn btn-quiet self-center" @click="L.loadHistory(true)">Show more ({{ L.historyTotal - L.history.length }})</button>
  </ScrollArea>
</template>

<style scoped>
.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
</style>
