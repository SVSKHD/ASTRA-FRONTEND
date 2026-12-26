<script setup lang="ts">
/**
 * Learning dashboard. Ten gauges (Gauge UI) from Aureon's indicators, each computed from recorded,
 * checked answers with its answer count; concepts per level for each language practised; the
 * latest evidence with how each answer counted. The Thinking Orb shows what Learning is doing
 * (real requests only) and opens the activity panel.
 */
import { computed, onActivated } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import ThinkingOrb from '@/components/ui/ThinkingOrb.vue'
import { useUi } from '@/stores/ui'
import { relDate } from '@/lib/date'
import { useLearning } from '../store'
import { orbState, lastEntry, fmtMs } from '../activity'
import LearningGauge from '../LearningGauge.vue'
import { ACTIVITY_LABEL, LEVEL_LABEL, type IndicatorKey, type Level } from '../types'

const ui = useUi()
const L = useLearning()
const GAUGES: { k: IndicatorKey; l: string; signed?: boolean }[] = [
  { k: 'understanding', l: 'Concept understanding' },
  { k: 'syntax_retention', l: 'Syntax retention' },
  { k: 'memory_strength', l: 'Memory strength' },
  { k: 'coding_accuracy', l: 'Coding accuracy' },
  { k: 'problem_solving', l: 'Problem solving' },
  { k: 'debugging', l: 'Debugging' },
  { k: 'exam_readiness', l: 'Exam readiness' },
  { k: 'mastery', l: 'Concepts mastered' },
  { k: 'weekly_improvement', l: 'Weekly improvement', signed: true },
  { k: 'revision_performance', l: 'Revision performance' },
]
const LEVELS: Exclude<Level, 'new'>[] = ['learning', 'practising', 'proficient', 'mastered']
const packs = computed(() =>
  Object.entries(L.progress?.packs ?? {})
    .map(([pack, lv]) => ({ pack, lv, total: LEVELS.reduce((n, k) => n + (lv[k] ?? 0), 0) }))
    .sort((a, b) => b.total - a.total),
)
const practised = computed(() => packs.value.reduce((n, p) => n + p.total, 0))
const mastered = computed(() => packs.value.reduce((n, p) => n + (p.lv.mastered ?? 0), 0))
const orbWord = computed(() => {
  const e = lastEntry.value
  if (!e) return 'Nothing has run yet'
  if (e.endedAt === null) return e.label + '…'
  return `${e.label}: ${e.state === 'error' ? 'failed' : 'done'} in ${fmtMs(e.endedAt - e.startedAt)}`
})
// coming back to the dashboard (sections stay alive) shows the latest numbers
let first = true
onActivated(() => (first ? (first = false) : void L.refresh()))
const name = (concept: string) => concept.split('.').slice(1).join(' › ').replace(/[-_]/g, ' ')
const pct = (v: number) => `${Math.round(v * 100)}%`
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-3.5 p-3 pb-10 md:p-4">
    <section class="card hero" aria-label="Your learning">
      <ThinkingOrb :state="orbState" :size="ui.mobile ? 60 : 76" label="Learning activity" :paused="ui.tab !== 'learning'" @open="ui.open('learnActivity')" />
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="text-[1.2em] font-[680]">{{ practised ? `${practised} concept${practised === 1 ? '' : 's'} practised, ${mastered} mastered` : 'Your learning record is empty' }}</span>
        <span class="text-[.86em] text-text2 [text-wrap:pretty]">
          {{ L.hasEvidence ? 'Every gauge is computed by Aureon from answers that were checked by tests, an exact answer or the AI, never from time spent or lessons opened.' : 'The gauges fill in from checked answers only: tests passed, exact answers, flashcard reviews. Nothing is estimated before then.' }}
        </span>
        <span class="text-[.76em] text-text3" aria-live="polite">{{ orbWord }}</span>
      </div>
      <div v-if="L.progress && L.progress.cards_total" class="flex flex-none flex-col items-end gap-0.5">
        <b class="text-[1.3em] tabular-nums">{{ L.progress.cards_due }}</b>
        <span class="text-[.74em] text-text3">cards due of {{ L.progress.cards_total }}</span>
      </div>
    </section>

    <section aria-label="Skill gauges" class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      <LearningGauge v-for="g in GAUGES" :key="g.k" :ind="L.indicator(g.k)" :label="g.l" :signed="g.signed" />
    </section>

    <div class="grid gap-3.5 lg:grid-cols-2">
      <section class="card" aria-label="Languages">
        <h2 class="h">Languages</h2>
        <ul v-if="packs.length" class="m-0 flex list-none flex-col gap-2.5 p-0">
          <li v-for="p in packs" :key="p.pack" class="flex flex-col gap-1">
            <div class="flex items-baseline justify-between gap-2 text-[.88em]">
              <span class="font-[620] capitalize">{{ p.pack }}</span>
              <span class="text-text3 tabular-nums">{{ p.lv.mastered ?? 0 }} of {{ p.total }} mastered</span>
            </div>
            <div class="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" :aria-label="LEVELS.map((k) => `${p.lv[k] ?? 0} ${LEVEL_LABEL[k].toLowerCase()}`).join(', ')">
              <i v-for="k in LEVELS" v-show="(p.lv[k] ?? 0) > 0" :key="k" class="seg" :class="k" :style="{ flex: p.lv[k] ?? 0 }" />
            </div>
          </li>
        </ul>
        <p v-else class="empty">Languages appear here once you practise a concept in them.</p>
        <div v-if="packs.length" class="flex flex-wrap gap-x-3 gap-y-1 text-[.72em] text-text3">
          <span v-for="k in LEVELS" :key="k" class="flex items-center gap-1"><i class="seg dot" :class="k" />{{ LEVEL_LABEL[k] }}</span>
        </div>
      </section>

      <section class="card" aria-label="Recent answers">
        <div class="flex items-center justify-between">
          <h2 class="h">Recent answers</h2>
          <button v-if="L.progress?.recent.length" class="chip" @click="L.section = 'history'">All history</button>
        </div>
        <ul v-if="L.progress?.recent.length" class="m-0 flex list-none flex-col gap-1.5 p-0">
          <li v-for="e in L.progress.recent.slice(0, 6)" :key="e.id" class="row">
            <span class="ms text-[18px]" :class="e.outcome === 'pass' ? 'text-ok' : e.outcome === 'partial' ? 'text-warn' : 'text-bad'">{{ e.outcome === 'pass' ? 'check_circle' : e.outcome === 'partial' ? 'adjust' : 'cancel' }}</span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-[.86em] font-[600]"><span class="capitalize">{{ name(e.concept) }}</span> · {{ ACTIVITY_LABEL[e.activity] }}</span>
              <span class="truncate text-[.74em] text-text3">{{ e.why }}</span>
            </span>
            <span class="flex flex-none flex-col items-end">
              <span class="text-[.8em] tabular-nums">{{ pct(e.credit) }}</span>
              <span class="text-[.7em] text-text3">{{ relDate(e.created_at.slice(0, 10)) }}</span>
            </span>
          </li>
        </ul>
        <p v-else class="empty">Answers you give in practice and assessments are listed here with how each one counted.</p>
      </section>
    </div>
  </ScrollArea>
</template>

<style scoped>
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.hero {
  flex-direction: row;
  align-items: center;
  gap: 14px;
  background: color-mix(in oklch, var(--accent) 10%, var(--fill));
}
.h {
  margin: 0;
  font-size: 0.95em;
  font-weight: 650;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 2px;
}
.seg {
  display: block;
  min-width: 6px;
  height: 100%;
}
.seg.dot {
  width: 8px;
  height: 8px;
  min-width: 0;
  border-radius: 2px;
}
.seg.learning {
  background: color-mix(in oklch, var(--accent) 28%, var(--fill));
}
.seg.practising {
  background: color-mix(in oklch, var(--accent) 55%, var(--fill));
}
.seg.proficient {
  background: color-mix(in oklch, var(--accent) 80%, var(--fill));
}
.seg.mastered {
  background: var(--accent);
}
.empty {
  margin: 0;
  padding: 18px 8px;
  text-align: center;
  font-size: 0.86em;
  color: var(--text3);
}
</style>
